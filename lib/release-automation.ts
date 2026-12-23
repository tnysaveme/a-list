import { withReleaseConflict } from './release-provenance';
import { createHash } from 'node:crypto';
import { imdbId, titleKey, verifiedIdentityId } from './film-identity';
import { evidenceAgreement, profileFingerprint, type SourceProfile } from './release-profile';
import type { MetadataEvidence } from './metadata';
import type { Movie, Release } from './model';
import { TRANSIENT_RETRY_MS } from './source-health';
import type { ReleaseReport } from './sources';
import type { ReviewedReportIdentity } from './reviewed-report-identities';

export const MATCH_RULE_VERSION = 10;
export const SIX_HOURS = 6 * 3600_000;
// Leave one minute of room for jitter in the existing ten-minute scheduler.
export const WTS_DISCOVERY_CACHE_MS = 9 * 60_000;
export type MatchMethod = 'reviewed' | 'structured' | 'corroborated';
export type FeedEntry = {
  report: ReleaseReport;
  revision: string;
  seenAt: string;
  checkedAt?: string;
  nextCheckAt?: string;
  sourceId?: string;
  movieId?: string;
  outcome?: string;
  priority?: number;
  saved?: boolean;
  dueAt?: string;
  queuedAt?: string;
  sourceModifiedAt?: string;
  measureFreshness?: boolean;
  durable?: boolean;
  queueVersion?: number;
  partial?: boolean;
  attempts?: number;
  failures?: number;
};
export type MatchRow = {
  source_id: string;
  profile: SourceProfile;
  fingerprint: string;
  status: string;
  approved_imdb_id: string | null;
  movie_id: string | null;
  reviewed_fingerprint: string | null;
  reviewed_at: string | null;
  rationale: string | null;
  checked_at: string;
  profile_checked_at: string | null;
  match_method: MatchMethod;
  rule_version: number;
  reports: ReleaseReport[];
  suggestions: MetadataEvidence[];
};
export class UnresolvedRelease extends Error {}

/** Credit inference is deliberately distinct from a source-supplied global ID. */
export function automaticEvidence(
  profile: SourceProfile,
  candidates: MetadataEvidence[],
  explicitId?: string,
): MetadataEvidence {
  if (explicitId && !imdbId(explicitId)) throw new UnresolvedRelease('conflicting_identity');
  const unique = [
    ...new Map(candidates.map((candidate) => [candidate.movie.id, candidate])).values(),
  ];
  const matches = unique.filter((candidate) => {
    if (profile.facts?.series || candidate.movie.mediaType === 'series') return false;
    const agreement = evidenceAgreement(profile, candidate);
    if (!imdbId(candidate.movie.id) || !agreement.title) return false;
    if (explicitId) return candidate.movie.id === explicitId;
    // Providers can use festival, production or distribution years. A disagreement needs
    // a third distinct shared cast member; title/year alone never supplies identity.
    const cast = new Set(agreement.cast.map(titleKey)).size;
    return (
      (agreement.director &&
        (cast >= (agreement.year ? 2 : 3) || (agreement.year && agreement.synopsis))) ||
      // Festival and theatrical years may differ. A complete shared synopsis plus
      // exact director, runtime, theatrical date and a cast name corroborates that
      // tight year drift without guessing spelling variants in actors' names.
      (agreement.director &&
        agreement.synopsis &&
        agreement.runtime &&
        agreement.theatrical &&
        cast >= 1 &&
        Math.abs(Number(profile.year) - Number(candidate.movie.year)) <= 1) ||
      // Four independent cast names and the primary page's explicit IMDb subject
      // tolerate spelling/nickname differences in the director field. Keep year drift tight.
      (candidate.primaryIdentityVerified === true &&
        cast >= 4 &&
        Math.abs(Number(profile.year) - Number(candidate.movie.year)) <= 1) ||
      // Sparse nonfiction is corroborated by other independent film facts, never title/year alone.
      (profile.facts?.nonfiction === true &&
        agreement.runtime &&
        Math.abs(Number(profile.year) - Number(candidate.movie.year)) <= 1 &&
        ((agreement.director && (agreement.theatrical || (cast >= 1 && agreement.year))) ||
          (candidate.primaryIdentityVerified === true &&
            agreement.closeDirector &&
            cast >= 1 &&
            agreement.sharedSynopsis >= 8)))
    );
  });
  if (matches.length !== 1)
    throw new UnresolvedRelease(matches.length ? 'ambiguous_identity' : 'insufficient_evidence');
  return matches[0];
}
export function cachedIdentity(row: MatchRow): ReviewedReportIdentity | undefined {
  if (
    row.status !== 'approved' ||
    !imdbId(row.approved_imdb_id) ||
    row.fingerprint !== row.reviewed_fingerprint
  )
    return;
  // Rule 1's exact-year matches remain valid under the stricter evidence required for year drift.
  if (
    row.match_method === 'corroborated' &&
    ![1, 2, 3, 4, 5, 6, 7, 8, 9, MATCH_RULE_VERSION].includes(row.rule_version)
  )
    return;
  return {
    sourceFilmId: row.source_id,
    sourceFilmUrl: row.profile.sourceFilmUrl,
    title: row.profile.title,
    year: row.profile.year,
    imdbId: row.approved_imdb_id,
    reviewedAt: row.reviewed_at || row.checked_at,
    method: row.match_method || 'reviewed',
    // Upgrade legacy proof from its stored evidence, not from a newly fetched page.
    profileFingerprint:
      row.fingerprint === profileFingerprint(row.profile, 1)
        ? profileFingerprint(row.profile)
        : row.fingerprint,
    evidence: {
      metadata: `https://v3-cinemeta.strem.io/meta/movie/${row.approved_imdb_id}.json`,
      releaseSource: `https://www.imdb.com/title/${row.approved_imdb_id}/`,
      corroboration: row.rationale || 'Persisted source identity',
    },
  };
}
export function activeReleaseIdentities(
  rows: MatchRow[],
  seeds: readonly ReviewedReportIdentity[],
) {
  const known = new Map(seeds.map((identity) => [identity.sourceFilmId, identity]));
  for (const row of rows) {
    const identity = cachedIdentity(row);
    if (identity) known.set(row.source_id, identity);
    else known.delete(row.source_id);
  }
  return [...known.values()];
}
export function inferredIdentity(
  profile: SourceProfile,
  evidence: MetadataEvidence,
  method: MatchMethod,
  now: string,
  fingerprint: string,
): ReviewedReportIdentity {
  const agreement = evidenceAgreement(profile, evidence);
  return {
    sourceFilmId: profile.sourceFilmId,
    sourceFilmUrl: profile.sourceFilmUrl,
    title: profile.title,
    year: profile.year,
    imdbId: evidence.movie.id,
    reviewedAt: now,
    method,
    profileFingerprint: fingerprint,
    evidence: {
      metadata: evidence.movie.overviewSource || evidence.movie.source,
      releaseSource: evidence.movie.source,
      corroboration:
        method === 'structured'
          ? 'Explicit source Movie identity'
          : `Rule ${MATCH_RULE_VERSION}: title match; exact director ${agreement.director}; near director ${agreement.closeDirector}; ${new Set(agreement.cast.map(titleKey)).size} shared cast; complete synopsis ${agreement.synopsis}; shared synopsis words ${agreement.sharedSynopsis}; runtime ${agreement.runtime}; theatrical date ${agreement.theatrical}; primary IMDb verified ${evidence.primaryIdentityVerified === true}; source year ${profile.year}, metadata year ${evidence.movie.year}; evidence ${evidence.movie.overviewSource || evidence.movie.source}`,
    },
  };
}
export function expansionMovie(
  metadata: Movie,
  reports: Release[],
  existing?: Movie,
  withdrawals: { source: string; kind: Release['kind'] }[] = [],
): Movie {
  if (metadata.mediaType === 'series' || existing?.mediaType === 'series')
    throw new UnresolvedRelease('not_movie');
  const id = metadata.imdbId || metadata.id;
  if (!imdbId(id) || (existing && verifiedIdentityId(existing) !== id))
    throw new UnresolvedRelease('conflicting_catalogue_identity');
  if (!reports.length || reports.some((report) => report.filmImdbId !== id))
    throw new UnresolvedRelease('unverified_report');
  const movie = existing || metadata,
    replaced = new Set(
      [...reports, ...withdrawals].map((report) => `${report.source}:${report.kind}`),
    );
  const releases = movie.releases.filter(
    (release) => !replaced.has(`${release.source}:${release.kind}`),
  );
  const kinds = new Set<string>();
  for (const report of reports) {
    if (kinds.has(report.kind)) continue;
    kinds.add(report.kind);
    const index = releases.findIndex((release) => release.kind === report.kind);
    if (index < 0) releases.push(report);
    else if (
      releases[index].sourceName === 'When To Stream' ||
      releases[index].confidence === 'rumored'
    )
      releases[index] = report;
    else releases[index] = withReleaseConflict(releases[index], report);
  }
  return {
    ...movie,
    discoveredFrom:
      movie.discoveredFrom ||
      (!existing || movie.id.startsWith('tt') ? 'When To Stream' : undefined),
    imdbId: id,
    identityVerifiedAt: new Date().toISOString(),
    checkedAt: new Date().toISOString(),
    releaseCheckedAt: existing ? existing.releaseCheckedAt : new Date().toISOString(),
    releases,
  };
}
export function feedRevision(report: ReleaseReport) {
  const { checkedAt: _, ...release } = report.release;
  void _;
  return createHash('sha256')
    .update(
      JSON.stringify({
        title: report.title,
        year: report.year,
        publishedAt: report.publishedAt,
        release,
      }),
    )
    .digest('hex');
}
/** The recent feed backs off like the durable queue; an unchanged broken page stays broken. */
export function releaseRetryDelay(failures: number) {
  return Math.min(24 * 3600_000, TRANSIENT_RETRY_MS * 2 ** Math.min(7, Math.max(0, failures - 1)));
}
export function mergeReleaseFeed(
  previous: FeedEntry[],
  reports: ReleaseReport[],
  now: string,
): FeedEntry[] {
  const old = new Map(previous.map((entry) => [entry.report.release.source, entry]));
  const fresh = [...new Map(reports.map((report) => [report.release.source, report])).values()].map(
    (report) => {
      const revision = feedRevision(report),
        entry = old.get(report.release.source);
      old.delete(report.release.source);
      return entry?.revision === revision
        ? { ...entry, report, seenAt: now }
        : { report, revision, seenAt: now };
    },
  );
  return [
    ...fresh,
    ...[...old.values()].filter(
      (entry) => Date.parse(entry.seenAt) > Date.parse(now) - 7 * 86400_000,
    ),
  ].slice(0, 80);
}
export function dueReleaseEntries(entries: FeedEntry[], now: number, limit = 5) {
  const rank = (entry: FeedEntry) =>
    entry.priority === 2
      ? 0
      : entry.dueAt && Date.parse(entry.dueAt) < now - 86400_000
        ? 1
        : entry.saved
          ? 2
          : !entry.checkedAt || entry.priority === 1
            ? 3
            : 4;
  const due = entries
    .filter((entry) => !entry.nextCheckAt || Date.parse(entry.nextCheckAt) <= now)
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (Date.parse(a.dueAt || a.checkedAt || a.seenAt) || 0) -
          (Date.parse(b.dueAt || b.checkedAt || b.seenAt) || 0),
    );
  const cap = Math.min(16, Math.max(0, limit));
  const selected = due.slice(0, cap);
  // Reserve one slot for each source of work unless higher-priority repairs fill it.
  for (const inventory of [true, false]) {
    const candidate = due.find((entry) => !!entry.report.inventory === inventory);
    if (!cap || !candidate || selected.some((entry) => !!entry.report.inventory === inventory))
      continue;
    const replace = selected.findLastIndex((entry) => rank(entry) >= 3);
    if (replace >= 0) selected[replace] = candidate;
  }
  return selected;
}
