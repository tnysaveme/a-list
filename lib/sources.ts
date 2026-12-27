import type { Movie, Release } from './model';
import { titleKey, verifiedIdentityId } from './film-identity';
import {
  assertListingSource,
  listingImdbId,
  listingQueryIsTitle,
  listingSubjectMatches,
  structuredFilmIdentity,
} from './source-identity';
import {
  sourceAttribute,
  profileReference,
  reviewedReportIdentity,
  type ReportReference,
  type ReviewedReportIdentity,
} from './reviewed-report-identities';
import { releaseConfidence } from './release-confidence';
import { sameReleaseTitle, profileFields, unrecognizedReleaseLabel } from './release-evidence';
export type ReleaseReport = {
  inventory?: boolean;
  title: string;
  year?: string;
  publishedAt?: string;
  imdbId?: string;
  identityVerifiedAt?: string;
  release: Release;
};
const BASE = 'https://www.dvdsreleasedates.com';
export function text(html: string): string {
  const accents: Record<string, string> = {
    aacute: 'á',
    eacute: 'é',
    iacute: 'í',
    oacute: 'ó',
    uacute: 'ú',
    agrave: 'à',
    egrave: 'è',
    igrave: 'ì',
    ograve: 'ò',
    ugrave: 'ù',
    auml: 'ä',
    euml: 'ë',
    iuml: 'ï',
    ouml: 'ö',
    uuml: 'ü',
    ntilde: 'ñ',
    ccedil: 'ç',
    rsquo: '’',
    lsquo: '‘',
    rdquo: '”',
    ldquo: '“',
    hellip: '…',
  };
  return html
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#x([\da-f]+);/gi, (_, x) => {
      const n = parseInt(x, 16);
      return n <= 0x10ffff ? String.fromCodePoint(n) : '';
    })
    .replace(/&#(\d+);/g, (_, x) => (Number(x) <= 0x10ffff ? String.fromCodePoint(Number(x)) : ''))
    .replace(/&([a-z]+);/gi, (whole, key: string) => {
      const decoded = accents[key.toLowerCase()];
      return decoded ? (key[0] === key[0].toUpperCase() ? decoded.toUpperCase() : decoded) : whole;
    })
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/\s+/g, ' ')
    .trim();
}
const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
export function dateFromText(input: string): string | null {
  const m = text(input).match(
    /(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*[,.]\s*|\s+)(20\d{2})\b/i,
  );
  if (!m) return null;
  const result = `${m[3]}-${String(months.findIndex((x) => x.toLowerCase() === m[1].toLowerCase()) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  const parsed = new Date(`${result}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === result
    ? result
    : null;
}
const MONTH =
  '(January|February|March|April|May|June|July|August|September|October|November|December)';
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?';
const dateRange = new RegExp(
  `(\\bbetween\\s+)?\\b${MONTH}\\s+${DAY}(?:\\s*,\\s*(20\\d{2}))?` +
    `(?:\\s*[-‐‑‒–—]\\s*|\\s+(through|thru|and)\\s+)` +
    `(?:${MONTH}\\s+)?${DAY}(?:\\s*[,.]\\s*|\\s+)(20\\d{2})\\b`,
  'gi',
);
/** A limited window ("December 25 – 31, 2026") opens on its first day; its last day is when the
 * film leaves. Two dates joined by "to" stay untouched, because they can describe a move. */
export function windowStarts(input: string): string {
  return input.replace(
    dateRange,
    (whole, between, month, day, startYear, joiner, endMonth, endDay, endYear) => {
      if (joiner?.toLowerCase() === 'and' && !between) return whole;
      const position = (name: string) =>
        months.findIndex((x) => x.toLowerCase() === name.toLowerCase());
      const from = position(month),
        to = position(endMonth || month);
      const year = startYear || String(Number(endYear) - (from > to ? 1 : 0));
      const opens = Number(year) * 10000 + from * 100 + Number(day),
        closes = Number(endYear) * 10000 + to * 100 + Number(endDay);
      return opens < closes ? `${between || ''}${month} ${day}, ${year}` : whole;
    },
  );
}
export function parseListing(
  html: string,
  digital: boolean,
  checkedAt = new Date().toISOString(),
): Movie[] {
  const movies: Movie[] = [];
  let date: string | null = null,
    confidence: Release['confidence'] = 'listed';
  const parts = html.split(/(?=<td[^>]*class=['"](?:reldate|dvdcell)\b)/i);
  for (const part of parts) {
    if (/^<td[^>]*class=['"]reldate\b/i.test(part)) {
      const heading = text(part.split(/<\/td>/i)[0]);
      date = dateFromText(heading);
      confidence = releaseConfidence(heading);
      continue;
    }
    const path = part.match(/href=['"](\/movies\/\d+\/[^'"]+)['"]/i)?.[1];
    const image = part.match(/<img[^>]*src=['"]([^'"]*\/posters\/[^'"]+)['"]/i)?.[1];
    const alt = part.match(/<img[^>]*alt=['"]([^'"]+)['"]/i)?.[1];
    if (!path || !image || !alt) continue;
    if (/\bTV (?:Mini[ -]?)?Series\b/i.test(text(alt))) continue;
    const id = path.match(/\/movies\/(\d+)/)![1];
    const source = BASE + text(path);
    const title = text(alt)
      .replace(/\s*(?:\(\d{4}\))?\s*DVD Release Date.*$/i, '')
      .trim();
    const poster = new URL(image.replace('/110/', '/300/'), BASE).href;
    const year =
      image.match(/-(20\d{2}|19\d{2})(?:-movie-poster)?\.jpg/i)?.[1] ||
      path.match(/\((18\d{2}|19\d{2}|20\d{2})\)/)?.[1] ||
      '';
    const rating = part.match(/imdblink right['"]>([^<]+)/)?.[1];
    const cellConfidence = releaseConfidence(text(part.split(/<\/td>/i)[0]));
    movies.push({
      id,
      title,
      year,
      poster,
      source,
      rating: rating ? text(rating) : undefined,
      checkedAt,
      theatrical: !digital && date ? date : undefined,
      ...(digital && date ? { primaryListingUnavailable: false } : {}),
      releases:
        digital && date
          ? [
              {
                kind: 'Digital',
                date,
                confidence: confidence === 'rumored' ? confidence : cellConfidence,
                evidence: 'listing',
                source,
                sourceName: 'DVDs Release Dates',
                checkedAt,
              },
            ]
          : [],
    });
  }
  return [...new Map(movies.map((m) => [m.id, m])).values()];
}
/** Exact searches can redirect to a native detail page instead of a results list. */
export function parseSearchResults(html: string, checkedAt = new Date().toISOString()): Movie[] {
  const results = html.split(/<div\b[^>]*\bid=['"]rightcolumn['"]/i)[0];
  const canonical = [...results.matchAll(/<link\b[^>]*>/gi)].find(
    (link) => sourceAttribute(link[0], 'rel') === 'canonical',
  );
  const sourceAttributeValue = canonical ? sourceAttribute(canonical[0], 'href') : undefined;
  const source = sourceAttributeValue ? text(sourceAttributeValue) : undefined;
  if (source) {
    const url = new URL(source),
      id = url.pathname.match(/^\/movies\/(\d{1,8})\/[^/]+\/?$/)?.[1];
    if (id) {
      if (
        url.protocol !== 'https:' ||
        url.hostname !== 'www.dvdsreleasedates.com' ||
        url.port ||
        url.username ||
        url.password ||
        !listingQueryIsTitle(url.search) ||
        url.hash
      )
        throw new Error('Search source identity mismatch');
      const headings = [...results.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)];
      if (headings.length === 1 && /\(\s*TV (?:Mini[ -]?)?Series\b/i.test(text(headings[0][1])))
        return [];
      const titleWithYear =
        headings.length === 1
          ? text(headings[0][1]).match(/^(.*?)\s+\(\s*((?:18|19|20)\d{2})\s*\)$/)
          : null;
      const fullHeading = headings.length === 1 ? text(headings[0][1]) : '';
      const heading =
        titleWithYear ||
        (fullHeading && !/[()]/.test(fullHeading) && listingImdbId(results)
          ? [fullHeading, fullHeading, '']
          : null);
      if (!heading) throw new Error('Search detail format changed');
      const image = [...results.matchAll(/<img\b[^>]*>/gi)].find(
        (image) => sourceAttribute(image[0], 'itemprop') === 'image',
      );
      const imagePath = image ? sourceAttribute(image[0], 'src') : undefined;
      const poster = imagePath ? new URL(imagePath, BASE).href : '';
      return [
        parseDetail(
          results,
          { id, title: heading[1], year: heading[2], source, poster, checkedAt, releases: [] },
          checkedAt,
        ),
      ];
    }
  }
  if (/<td\b[^>]*class=['"]dvdcell\b/i.test(results))
    return parseListing(
      results.slice(results.search(/<td\b[^>]*class=['"]dvdcell\b/i)),
      false,
      checkedAt,
    );
  if (/no (?:search )?results|no movies (?:found|match)/i.test(text(results))) return [];
  throw new Error('Search results format changed');
}
/** The US opening a film's own page lists. It is never a home release. */
export const theatreDate = (html: string) =>
  dateFromText(
    html.match(
      /Theater date[\s\S]{0,80}?<span\b[^>]*class=['"]mediumtext['"][^>]*>([\s\S]*?)<\/span>/i,
    )?.[1] || '',
  ) || undefined;

export function parseDetail(
  html: string,
  movie: Movie,
  checkedAt = new Date().toISOString(),
): Movie {
  const decodedSource = text(movie.source);
  if (decodedSource !== movie.source)
    movie = {
      ...movie,
      source: decodedSource,
      releases: movie.releases.map((release) =>
        release.source === movie.source ? { ...release, source: decodedSource } : release,
      ),
      ...(movie.overviewSource === movie.source ? { overviewSource: decodedSource } : {}),
    };
  assertListingSource(movie);
  const theatrical = theatreDate(html);
  const heading = text(html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)?.[1] || '');
  const sourceId = listingImdbId(html),
    expectedId = verifiedIdentityId(movie);
  if (expectedId && sourceId !== expectedId) throw new Error('Film source identity mismatch');
  const nativeSubject = listingSubjectMatches(html, movie, text);
  const series = /\(\s*TV (?:Mini[ -]?)?Series\b/i.test(
    text(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || ''),
  );
  if (series && !nativeSubject) throw new Error('Film source identity mismatch');
  const mediaType = series ? 'series' : movie.mediaType || (nativeSubject ? 'movie' : undefined);
  const repaired = !!sourceId && !!movie.imdbId && sourceId !== movie.imdbId;
  const overview = parseSynopsis(html);
  const identityAndSynopsis = {
    imdbId: sourceId,
    identityVerifiedAt: sourceId ? checkedAt : undefined,
    mediaType,
    ...(repaired
      ? { metadataCheckedAt: undefined, synopsisCheckedAt: undefined, metadataIssue: undefined }
      : {}),
    overview: overview || (!repaired ? movie.overview : undefined),
    overviewSource: overview ? movie.source : !repaired ? movie.overviewSource : undefined,
    ...(theatrical ? { theatrical } : {}),
  };
  // A positively verified TV subject is excluded before considering release markup.
  if (series)
    return {
      ...movie,
      ...identityAndSynopsis,
      releases: [],
      checkedAt,
      releaseCheckedAt: checkedAt,
      primaryListingUnavailable: false,
    };
  if (
    !/\b(?:Digital HD|(?:DVD|Blu-ray)(?: and Blu-ray)? release(?: date)?|(?:digital|home) release date)\b/i.test(
      heading,
    )
  ) {
    // Old source pages with no release section are coverage gaps, not outages.
    // Existing dates stay unverified until the source positively supplies new evidence.
    if (heading || !nativeSubject || !sourceId) throw new Error('Movie source format changed');
    return {
      ...movie,
      ...identityAndSynopsis,
      checkedAt,
      releaseCheckedAt: checkedAt,
      primaryListingUnavailable: true,
    };
  }
  const digital = heading
    .match(
      /\b(?:(?:estimated|expected|rumou?red|tentative|unconfirmed)\s+)?Digital HD\b([\s\S]*)/i,
    )?.[0]
    .split(/\b(?:DVD|Blu[ -]?ray|theatrical|cinemas?|theatres?|theaters?)\b/i)[0];
  const withdrawal = digital
    ? [
        ...digital.matchAll(
          /\b(?:withdrawn|cancelled|canceled|postponed indefinitely|no longer scheduled)\b/gi,
        ),
      ].at(-1)
    : undefined;
  const replacement = digital?.match(
    /\b(?:postponed|delayed|moved|rescheduled)\b[\s\S]*?\bto\b([\s\S]*)/i,
  );
  // A later replacement supersedes the old cancellation; a later withdrawal still wins.
  const date = replacement
    ? !withdrawal || replacement.index! > withdrawal.index!
      ? dateFromText(replacement[1])
      : null
    : digital && !withdrawal
      ? dateFromText(digital)
      : null;
  // Only the Digital HD statement counts. DVD and theatrical dates are never substituted.
  const releases: Release[] = movie.releases.filter(
    (r) => r.kind === 'Subscription' || (!date && r.sourceName === 'When To Stream'),
  );
  if (date)
    releases.push({
      kind: 'Digital',
      date,
      confidence: releaseConfidence(digital!),
      evidence: 'detail',
      source: movie.source,
      sourceName: 'DVDs Release Dates',
      checkedAt,
    });
  if (!date && !expectedId && movie.releases.some((r) => r.sourceName === 'DVDs Release Dates')) {
    if (!nativeSubject) throw new Error('Movie source subject not verified');
  }
  return {
    ...movie,
    ...identityAndSynopsis,
    releaseCheckedAt: checkedAt,
    checkedAt,
    primaryListingUnavailable: false,
    releases,
  };
}
export function parseSynopsis(html: string): string | undefined {
  const content = html.match(
    /<([a-z][\w:-]*)\b[^>]*\bitemprop=['"]description['"][^>]*>([\s\S]*?)<\/\1>/i,
  )?.[2];
  if (content) {
    const overview = text(content);
    if (overview) return overview.slice(0, 4000);
  }
  for (const script of html.matchAll(
    /<script\b[^>]*type=['"]application\/ld\+json['"][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      const root = JSON.parse(script[1]);
      const items = Array.isArray(root) ? root : root['@graph'] || [root];
      for (const item of items)
        if (
          (item['@type'] === 'Movie' ||
            (Array.isArray(item['@type']) && item['@type'].includes('Movie'))) &&
          typeof item.description === 'string'
        )
          return text(item.description).slice(0, 4000) || undefined;
    } catch {}
  }
  return undefined;
}
export function parseReports(xml: string, target?: Pick<Movie, 'title'>): ReleaseReport[] {
  const result: ReleaseReport[] = [];
  for (const item of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const title = text(item[1].match(/<title>([\s\S]*?)<\/title>/)?.[1] || '');
    const description = windowStarts(
      text(item[1].match(/<description>([\s\S]*?)<\/description>/)?.[1] || ''),
    );
    const source = text(item[1].match(/<link>([\s\S]*?)<\/link>/)?.[1] || '');
    const targeted =
      target &&
      ` ${titleKey(title)} `.includes(` ${titleKey(target.title)} `) &&
      /\b(?:digital|streaming|pvod|tvod|svod|vod)\b/i.test(title);
    const film = targeted
      ? target.title
      : title.match(
          /(?<![\p{L}\p{N}])([\p{Lu}][\p{Lu}\p{M}0-9 ’':,!?.&-]{2,}?)\s+(?:Sets|Gets|Digital|Streaming|Now Available|Is Now|Will Stream)/u,
        )?.[1];
    const listed = reportWindow(description, title);
    if (!film || !listed || !source.startsWith('https://whentostream.com/')) continue;
    const { date, platform } = listed;
    if (!platform && /\bSVOD\b|subscription/i.test(description)) continue;
    const publishedAt =
      text(item[1].match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || '') || undefined;
    result.push({
      title: film,
      publishedAt,
      release: {
        date,
        kind: platform ? 'Subscription' : /PVOD/i.test(description) ? 'PVOD' : 'Digital',
        platform,
        confidence: releaseConfidence(description),
        source,
        sourceName: 'When To Stream',
        checkedAt: new Date().toISOString(),
      },
    });
  }
  return result;
}
/** RSS profile titles shortlist native pages; they never establish a film identity or date. */
export function parseReportProfiles(xml: string, movie: Pick<Movie, 'title' | 'year'>) {
  const profiles = new Map<string, { title: string; year: string; source: string }>();
  for (const item of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const title = text(item[1].match(/<title>([\s\S]*?)<\/title>/)?.[1] || '').match(
      /^(.*?)\s+\(((?:18|19|20)\d{2})\)$/,
    );
    const source = text(item[1].match(/<link>([\s\S]*?)<\/link>/)?.[1] || '');
    if (!title || !sameReleaseTitle(title[1], movie.title)) continue;
    try {
      const url = new URL(source);
      if (
        url.origin !== 'https://whentostream.com' ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        !/^\/[a-z0-9-]+\/$/.test(url.pathname)
      )
        continue;
      const previous = profiles.get(source);
      if (
        !previous ||
        Math.abs(Number(title[2]) - Number(movie.year)) <
          Math.abs(Number(previous.year) - Number(movie.year))
      )
        profiles.set(source, { title: title[1], year: title[2], source });
    } catch {}
  }
  return [...profiles.values()]
    .sort(
      (a, b) =>
        Math.abs(Number(a.year) - Number(movie.year)) -
        Math.abs(Number(b.year) - Number(movie.year)),
    )
    .slice(0, 2);
}
// Subscription services named by the source. Longer names precede their prefixes.
const SERVICES =
  'HBO Max|Netflix|Shudder|Hulu|Peacock|Disney\\+|Prime Video|Paramount\\+|MGM\\+|Apple TV\\+?|' +
  'AMC\\+|Starz|MUBI|The Criterion Channel|Criterion Channel|Screambox|Sundance Now|Fandor|' +
  'Crunchyroll|Kanopy|PBS App|Wonder Project';
const servicePattern = new RegExp(`(?<![\\p{L}\\p{N}])(${SERVICES})(?=[^\\p{L}\\p{N}]|$)`, 'iu');
/** Read only labelled home-release fields on this native film page. TBA never supplies a date. */
export function profileReleaseEvidence(html: string, reference: ReportReference) {
  const native = profileReference(html, reference.title, text);
  if (
    !native ||
    native.sourceFilmId !== reference.sourceFilmId ||
    native.sourceFilmUrl !== reference.sourceFilmUrl ||
    native.year !== reference.year
  )
    throw new Error('Source film identity changed');
  const labels = profileFields(html, text);
  if (
    !['vod release date', 'pvod release date', 'svod release date'].some((label) =>
      labels.has(label),
    )
  )
    throw new Error('Release profile format changed');
  const reports: ReleaseReport[] = [];
  const withdrawnKinds: Release['kind'][] = [],
    unknownKinds: Release['kind'][] = [],
    absentKinds: Release['kind'][] = [],
    malformedKinds: Release['kind'][] = [];
  for (const [label, kind] of [
    ['VOD', 'Digital'],
    ['PVOD', 'PVOD'],
    ['SVOD', 'Subscription'],
  ] as const) {
    const fields = labels.get(`${label.toLowerCase()} release date`) || [];
    if (fields.length > 1) throw new Error('Ambiguous profile release dates');
    const field = fields[0] && windowStarts(fields[0]);
    if (!field) {
      absentKinds.push(kind);
      unknownKinds.push(kind);
      continue;
    }
    const replacement = field.match(
      /\b(?:postponed|delayed|moved|rescheduled)\b[\s\S]*?\bto\b([\s\S]*)/i,
    );
    const withdrawal = [
      ...field.matchAll(
        /\b(?:T\s*B\s*[AD]|N\s*\/\s*A|not applicable|withdrawn|cancelled|canceled|postponed indefinitely|no longer scheduled)\b/gi,
      ),
    ].at(-1);
    const input =
      replacement && (!withdrawal || replacement.index! > withdrawal.index!)
        ? replacement[1]
        : field;
    if (withdrawal && input === field) {
      withdrawnKinds.push(kind);
      continue;
    }
    const dates = [
      ...input.matchAll(
        /(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:st|nd|rd|th)?(?:\s*[,.]\s*|\s+)20\d{2}\b/gi,
      ),
    ];
    let date = dates.length === 1 ? dateFromText(dates[0][0]) : null;
    let platform = kind === 'Subscription' ? field.match(servicePattern)?.[1] : undefined;
    // A native SVOD field can list separate platform premieres. Accept only complete,
    // unambiguous date (platform) segments and retain the first subscription availability.
    if (kind === 'Subscription' && dates.length > 1) {
      // A comma separates windows only after a closed platform; dates contain commas too.
      const segments = input.split(/;|(?<=\))\s*,/).map((part) => part.trim());
      const windows = segments.map((part) => {
        const listed = dates.find((candidate) => part.startsWith(candidate[0]));
        if (!listed) return null;
        const remainder = part.slice(listed[0].length).trim();
        const name = remainder.match(/^\(([^()]+)\)$/)?.[1];
        const recognized = name?.match(servicePattern)?.[1];
        const value = dateFromText(listed[0]);
        return value && recognized && recognized.toLowerCase() === name?.toLowerCase()
          ? { date: value, platform: recognized }
          : null;
      });
      if (
        segments.length === dates.length &&
        windows.every((window) => window !== null) &&
        new Set(
          windows.map((window) =>
            window.platform.toLowerCase().replace(/^apple tv\+$/, 'apple tv'),
          ),
        ).size === windows.length
      ) {
        const first = windows.toSorted((a, b) => a.date.localeCompare(b.date))[0];
        date = first.date;
        platform = first.platform;
      }
    }
    if (!date) {
      malformedKinds.push(kind);
      unknownKinds.push(kind);
      continue;
    }
    reports.push({
      title: native.title,
      year: native.year,
      release: {
        kind,
        date,
        confidence: releaseConfidence(field),
        source: native.sourceFilmUrl,
        sourceName: 'When To Stream',
        checkedAt: new Date().toISOString(),
        ...(platform ? { platform } : {}),
      },
    });
  }
  // A field the source deleted no longer lists its window. Trust its absence only when the
  // rest of the page is fully understood; a renamed or unreadable field proves nothing.
  const removedKinds =
    reports.length && !malformedKinds.length && !unrecognizedReleaseLabel(html, text)
      ? [...absentKinds]
      : [];
  return { reports, withdrawnKinds, unknownKinds, absentKinds, malformedKinds, removedKinds };
}
export function parseProfileReports(
  html: string,
  reference: ReportReference,
  requiredKind?: Release['kind'],
): ReleaseReport[] {
  const evidence = profileReleaseEvidence(html, reference);
  if (
    requiredKind &&
    evidence.unknownKinds.includes(requiredKind) &&
    !evidence.removedKinds.includes(requiredKind)
  )
    throw new Error('Release profile date format changed');
  return evidence.reports;
}
export const normalized = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const reportPlatforms = (description: string) =>
  [
    new RegExp(
      `\\b(?:arriving|(?:will )?begin streaming|streaming|(?:will )?launch|(?:will )?premiere|(?:will )?debut) on (${SERVICES})(?=\\W|$)`,
      'gi',
    ),
    new RegExp(`\\bon (?:the )?(${SERVICES})\\s+(?:streaming\\s+)?platform\\b`, 'gi'),
    // Some original-film announcements name the service first, then refer to its platform.
    new RegExp(
      `^(${SERVICES})(?=\\W|$)[\\s\\S]*?\\b(?:will launch|will begin streaming|premieres?|debuts?) on (?:their|its) platform on\\b`,
      'gi',
    ),
  ].flatMap((pattern) =>
    [...description.matchAll(pattern)].map((match) => ({ name: match[1], index: match.index })),
  );
const reportPlatform = (description: string): string | undefined =>
  reportPlatforms(description)[0]?.name;
/** Bind each date to its nearest release context, rather than a trailer's cinema date. */
function reportWindow(
  description: string,
  headline: string,
): { date: string; platform?: string } | null {
  const dates = [
    ...description.matchAll(
      /(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:st|nd|rd|th)?(?:\s*[,.]\s*|\s+)20\d{2}\b/gi,
    ),
  ];
  const service = reportPlatform(description);
  let previousEnd = 0;
  for (const date of dates) {
    const start = previousEnd;
    const context = description.slice(start, date.index);
    previousEnd = date.index! + date[0].length;
    const markers = [
      ...context.matchAll(
        /\b(digital|pvod|tvod|svod|vod|streaming|subscription|platform|theaters?|theatres?|theatrical|cinemas?|dvd|blu[ -]?ray|physical)\b/gi,
      ),
    ];
    const last = markers.at(-1)?.[1];
    const home = last
      ? /^(digital|pvod|tvod|svod|vod|streaming|subscription|platform)$/i.test(last) &&
        (last.toLowerCase() !== 'platform' ||
          !!service ||
          /\b(digital|pvod|tvod|svod|vod)\b/i.test(context))
      : !!reportPlatform(context) ||
        (dates.length === 1 && /\b(digital|streaming|pvod|tvod|svod|vod)\b/i.test(headline));
    if (home) {
      const value = dateFromText(date[0]);
      if (!value) return null;
      // An article can recap an earlier service; the date belongs to the one named beside it.
      const beside = reportPlatforms(description)
        .filter((named) => named.index >= start && named.index < date.index!)
        .sort((a, b) => b.index - a.index)[0]?.name;
      return { date: value, platform: beside || service };
    }
  }
  return null;
}
export function parseReportDetail(html: string, release: Release): Release | null {
  const body = html.match(/itemprop=['"]articleBody['"][^>]*>([\s\S]*?)<\/p>/i)?.[1];
  const meta = html.match(/property=['"]og:description['"][^>]*content=(["'])([\s\S]*?)\1/i)?.[2];
  const description = windowStarts(text(body || meta || ''));
  const headline = text(
    html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ||
      new URL(release.source).pathname.replace(/-/g, ' '),
  );
  const listed = reportWindow(description, headline);
  if (!description) throw new Error('Release report format changed');
  if (!listed || /no longer|withdrawn|postponed|no date|cancelled|canceled/i.test(description))
    return null;
  const { date, platform } = listed;
  if (!platform && /\bSVOD\b|subscription/i.test(description)) return null;
  return {
    ...release,
    ...(platform ? { kind: 'Subscription' as const, platform } : {}),
    date,
    confidence: releaseConfidence(description),
    checkedAt: new Date().toISOString(),
  };
}
export function parseVerifiedReport(
  html: string,
  report: ReleaseReport,
  identities?: readonly ReviewedReportIdentity[],
): ReleaseReport | null {
  try {
    const url = new URL(report.release.source);
    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'whentostream.com' ||
      report.release.sourceName !== 'When To Stream'
    )
      return null;
  } catch {
    return null;
  }
  const structured = structuredFilmIdentity(html, report.title);
  if (structured.ambiguous) return null;
  const reviewed = reviewedReportIdentity(html, report.title, text, identities, report.imdbId);
  if (structured.imdbId && reviewed && structured.imdbId !== reviewed.imdbId) return null;
  // Structured provenance belongs to this article's explicit Movie data, not a cached crosswalk.
  if (!structured.imdbId && reviewed?.method === 'structured') return null;
  const subject = structured.imdbId ? structured : reviewed;
  // A release year in article copy is never the film's production year.
  if (!subject?.imdbId) return null;
  if (report.imdbId && report.imdbId !== subject.imdbId) return null;
  if (report.year && subject.year && report.year !== subject.year && !report.imdbId) return null;
  const native = profileReference(html, report.title, text);
  if (native && native.sourceFilmUrl !== report.release.source) return null;
  const release = native
    ? parseProfileReports(html, native, report.release.kind).find(
        (r) => r.release.kind === report.release.kind,
      )?.release
    : parseReportDetail(html, report.release);
  return release
    ? {
        ...report,
        imdbId: subject.imdbId,
        year: subject.year,
        identityVerifiedAt: release.checkedAt,
        release: {
          ...release,
          filmImdbId: subject.imdbId,
          filmIdentityMethod: structured.imdbId ? 'structured' : reviewed!.method || 'reviewed',
          filmIdentitySource: structured.imdbId ? report.release.source : reviewed!.sourceFilmUrl,
        },
      }
    : null;
}
export async function fetchSource(url: string, init?: RequestInit): Promise<string> {
  // Older persisted listing hrefs contain HTML entities; decode before URL parsing
  // so an apostrophe's &#039; cannot turn the rest of the path into a fragment.
  url = text(url);
  const u = new URL(url);
  if (
    !['www.dvdsreleasedates.com', 'whentostream.com'].includes(u.hostname) ||
    u.protocol !== 'https:'
  )
    throw new Error('Unsupported movie source');
  const cacheOptions =
    init?.cache !== 'no-store' && (!init?.method || init.method === 'GET')
      ? { next: { revalidate: 21600 } }
      : {};
  const signal = init?.signal
    ? AbortSignal.any([init.signal, AbortSignal.timeout(12000)])
    : AbortSignal.timeout(12000);
  const response = await fetch(url, {
    ...cacheOptions,
    ...init,
    signal,
    headers: { 'User-Agent': 'A-List/1.0 (personal US movie release tracker)', ...init?.headers },
  });
  if (!response.ok) throw new Error(`Release source returned ${response.status}`);
  const body = await response.text();
  if (body.length < 500 || body.length > 2_000_000)
    throw new Error('Unexpected release source response');
  return body;
}
