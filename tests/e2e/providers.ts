import { releaseDay } from '../../lib/release-day';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { discoverMovies, movieCard } from '../../lib/catalogue-view';
import { calendarRelease, calendarReleaseGroups, type Movie } from '../../lib/model';
const user = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'fixture@example.invalid',
  aud: 'authenticated',
  role: 'authenticated',
  email_confirmed_at: new Date().toISOString(),
  app_metadata: { provider: 'email' },
  user_metadata: {},
};
const initialToken = '11111111-1111-4111-8111-111111111111' + 'a'.repeat(32);
const films: Movie[] = Array.from({ length: 32 }, (_, i) => ({
  id: String(i + 1),
  title: `Fixture Film ${String(i).padStart(2, '0')}`,
  year: '2026',
  source: `https://www.dvdsreleasedates.com/movies/${i + 1}/fixture`,
  poster: '',
  overview: 'A deterministic fixture synopsis.',
  synopsisCheckedAt: new Date().toISOString(),
  checkedAt: new Date().toISOString(),
  releaseCheckedAt: new Date().toISOString(),
  releases: [
    {
      kind: 'Digital',
      date: '2099-11-01',
      confidence: i === 0 ? 'rumored' : 'listed',
      source: 'https://example.invalid/fixture',
      sourceName: 'Fixture',
    },
  ],
}));
const initialFilms = JSON.parse(JSON.stringify(films)) as Movie[];
const refreshAfter = new Map<string, string>();
const lookupState = new Map<
  string,
  { lookupVersion: number; nextCheckAt: string; outcome?: string; failures?: number }
>();
const watched = new Map<string, string>();
const downloaded = new Map<string, string>();
const shelfColumns = [
  ['watched_at', watched],
  ['downloaded_at', downloaded],
] as const;
const onCalendar = (id: string) => saved.has(id) && !watched.has(id) && !downloaded.has(id);
let saved = new Set<string>(),
  includeRumors = true,
  feedToken = initialToken,
  deleted = false,
  dismissedThrough = '',
  flags: Record<string, unknown> = {};
const redis = new Map<string, string>();
const usedEmailTokens = new Set<string>();
let emailVerifications = 0;
let sessionRefreshes = 0;
function reset() {
  films.splice(0, films.length, ...JSON.parse(JSON.stringify(initialFilms)));
  saved = new Set(films.slice(0, 27).map((m) => m.id));
  includeRumors = true;
  feedToken = initialToken;
  deleted = false;
  dismissedThrough = '';
  flags = {};
  usedEmailTokens.clear();
  emailVerifications = 0;
  sessionRefreshes = 0;
  redis.clear();
  refreshAfter.clear();
  lookupState.clear();
  watched.clear();
  downloaded.clear();
  for (const m of films) {
    m.releaseCheckedAt = new Date().toISOString();
    refreshAfter.set(m.id, '2099-01-01T00:00:00Z');
  }
}
reset();
const membership = (m: Movie) => ({
  ...m,
  saved: saved.has(m.id),
  tracked: onCalendar(m.id),
  watchedAt: saved.has(m.id) ? watched.get(m.id) || null : null,
  downloadedAt: saved.has(m.id) ? downloaded.get(m.id) || null : null,
  addedAt: '2026-10-26T00:00:00Z',
});
/** `revision` moves both lists; `catalogueRevision` stands for a change to films nobody saved. */
const catalogueVersion = () => `${flags.revision || 0}:${flags.catalogueRevision || 0}`;
function revisions() {
  const hash = (value: unknown) => createHash('md5').update(JSON.stringify(value)).digest('hex');
  const personal = [
    flags.revision || 0,
    flags.releaseDay || releaseDay(),
    [...saved].sort(),
    [...watched].sort(),
    [...downloaded].sort(),
    includeRumors,
  ];
  const content = (list: Movie[]) =>
    list.map((m) => [m.id, m.title, m.poster, m.releases.map((r) => [r.kind, r.date])]);
  return {
    library: hash([personal, content(films.filter((m) => saved.has(m.id)))]),
    catalogue: hash([personal, catalogueVersion(), content(films)]),
  };
}
const account = () => ({ id: user.id, feed_token: feedToken, include_rumors: includeRumors });
function page(args: Record<string, unknown>) {
  const today = typeof flags.releaseDay === 'string' ? flags.releaseDay : releaseDay();
  const all = films.filter((m) => saved.has(m.id)).map(membership),
    sort = String(args.p_sort || 'release'),
    filter = String(args.p_filter || 'all'),
    offset = Number(args.p_offset || 0),
    limit = Number(args.p_limit || 25),
    active = all.filter((m) => m.tracked),
    arrived = filter === 'watched' ? 'watchedAt' : 'downloadedAt',
    filtered =
      filter === 'watched' || filter === 'downloaded'
        ? all
            .filter((m) => m[arrived] && (filter === 'watched' || !m.watchedAt))
            .sort((a, b) =>
              sort === 'title'
                ? a.title.localeCompare(b.title)
                : (b[arrived] || '').localeCompare(a[arrived] || '') ||
                  a.title.localeCompare(b.title),
            )
        : discoverMovies(active, filter, sort, today);
  const upcoming = active
    .map((movie) => ({ movie, release: calendarRelease(movie, includeRumors, today) }))
    .filter((v) => v.release && v.release.date >= today)
    .sort((a, b) => a.release!.date.localeCompare(b.release!.date))[0];
  const end = new Date(`${today}T12:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 7);
  const weekReleases = active
    .map((movie) => ({ movie, release: calendarRelease(movie, includeRumors, today) }))
    .filter(
      (entry) =>
        entry.release &&
        entry.release.date >= today &&
        entry.release.date < end.toISOString().slice(0, 10),
    )
    .sort(
      (a, b) =>
        a.release!.date.localeCompare(b.release!.date) ||
        a.movie.title.localeCompare(b.movie.title),
    );
  return {
    movies: flags.renderCount
      ? Array.from({ length: Number(flags.renderCount) }, (_, index) => ({
          ...filtered[index % filtered.length],
          id: index === 0 ? filtered[0].id : `render-sample-${index}`,
          title: index === 0 ? filtered[0].title : `Render sample ${index}`,
        }))
      : filtered.slice(offset, offset + limit),
    total: Number(flags.renderCount) || all.length,
    filteredTotal: Number(flags.renderCount) || filtered.length,
    watchedTotal: all.filter((m) => m.watchedAt).length,
    downloadedTotal: all.filter((m) => m.downloadedAt && !m.watchedAt).length,
    trackedCount: active.length,
    knownCount: active.length,
    listedEvents: active.flatMap((m) => calendarReleaseGroups(m, false)).length,
    rumoredEvents: active.flatMap((m) =>
      calendarReleaseGroups(m).filter((group) => group.every((r) => r.confidence === 'rumored')),
    ).length,
    upcoming: upcoming?.movie || null,
    upcomingRelease: upcoming?.release || null,
    weekReleases,
  };
}
function execute(command: unknown[]) {
  const [op, key, value] = command as string[];
  switch (op.toLowerCase()) {
    case 'get':
      return redis.get(key) || null;
    case 'set':
      if (command.includes('nx') && redis.has(key)) return null;
      redis.set(key, typeof value === 'string' ? value : JSON.stringify(value));
      return 'OK';
    case 'del':
      for (const k of command.slice(1)) redis.delete(String(k));
      return 1;
    case 'eval':
    case 'evalsha':
      if (Number(command[2]) === 2) return [100, 120];
      redis.delete(String(command[3]));
      return 1;
    case 'hincrby':
      return 1;
    case 'expire':
      return redis.has(key) ? 1 : 0;
    case 'hgetall':
      return [];
    default:
      throw Error(`Unexpected Redis fixture command ${op}`);
  }
}
export const server = createServer(async (req, res) => {
  const url = new URL(req.url!, 'http://127.0.0.1:4318');
  let body: unknown = {};
  let raw = '';
  for await (const c of req) raw += c;
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {}
  const json = (value: unknown, status = 200) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(value));
  };
  if (url.pathname === '/poster.jpg') {
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.end(await readFile(new URL('../../public/link-preview.jpg', import.meta.url)));
    return;
  }
  if (url.pathname === '/_control') {
    if ((body as { reset?: boolean }).reset) reset();
    else {
      flags = { ...flags, ...(body as object) };
      if (Array.isArray(flags.libraryIds)) saved = new Set(flags.libraryIds.map(String));
      if (!flags.keepCache) redis.clear();
      if (typeof flags.releaseDate === 'string') films[1].releases[0].date = flags.releaseDate;
      // Visual fixtures can use the catalogue's actual artwork and metadata.
      for (const [id, value] of Object.entries(
        (flags.movieMetadata || {}) as Record<string, Partial<Movie>>,
      )) {
        const film = films.find((movie) => movie.id === id);
        if (film) {
          for (const key of [
            'title',
            'year',
            'poster',
            'overview',
            'rating',
            'theatrical',
          ] as const)
            if (typeof value[key] === 'string') film[key] = value[key];
        }
      }
      for (const [id, poster] of Object.entries(
        (flags.moviePosters || {}) as Record<string, string>,
      )) {
        const film = films.find((movie) => movie.id === id);
        if (film) film.poster = poster;
      }
      for (const [id, releases] of Object.entries(
        (flags.movieReleases || {}) as Record<string, Movie['releases']>,
      )) {
        const film = films.find((movie) => movie.id === id);
        if (film) film.releases = releases;
      }
      for (const id of (flags.staleMovies || []) as string[]) {
        const film = films.find((m) => m.id === id);
        if (film) {
          film.releaseCheckedAt = '2000-01-01T00:00:00Z';
          refreshAfter.set(id, '2000-01-01T00:00:00Z');
        }
      }
    }
    return json({ ok: true });
  }
  if (url.pathname === '/_auth-observation') return json({ emailVerifications, sessionRefreshes });
  if (url.pathname.startsWith('/redis')) {
    if (flags.redisUnavailable) return json({ error: 'fixture unavailable' }, 503);
    try {
      return json(
        url.pathname.endsWith('/pipeline')
          ? (body as unknown[][]).map((cmd) => ({ result: execute(cmd) }))
          : { result: execute(body as unknown[]) },
      );
    } catch (error) {
      return json({ error: String(error) }, 400);
    }
  }
  if (url.pathname === '/source') {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    if (flags.sourceSuccess) {
      const source = url.searchParams.get('url')!;
      const id = new URL(source).pathname.split('/')[2];
      const movie = films.find((m) => m.id === id)!;
      res.end(
        `<link rel="canonical" href="${source}"><h1>${movie.title} (${movie.year})</h1><h2>Digital HD release date November 2, 2099</h2><!--${'.'.repeat(600)}-->`,
      );
    } else {
      res.statusCode = 503;
      res.end('Temporary source outage');
    }
    return;
  }
  if (url.pathname.startsWith('/auth/')) {
    if (flags.authUnavailable)
      return json({ message: 'Unavailable', code: 'unexpected_failure' }, 503);
    if (req.method === 'DELETE') {
      deleted = true;
      saved.clear();
      return json({});
    }
    if (url.pathname.endsWith('/logout')) return json({});
    if (flags.authExpired || deleted)
      return json({ message: 'Session expired', code: 'session_not_found' }, 401);
    if (url.pathname.endsWith('/token')) {
      sessionRefreshes++;
      const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
      const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: user.id, aud: 'authenticated', exp: 4102444800, iat: 1792972800, role: 'authenticated' })}.refreshed-signature`;
      return json({
        access_token: token,
        refresh_token: 'fixture-refreshed',
        expires_in: 3600,
        expires_at: 4102444800,
        token_type: 'bearer',
        user,
      });
    }
    if (url.pathname.endsWith('/verify')) {
      emailVerifications++;
      const args = body as { token_hash?: string; type?: string };
      const token = args.token_hash || '';
      if (token !== 'a'.repeat(64) || usedEmailTokens.has(token) || args.type !== 'email')
        return json({ message: 'Expired token', code: 'otp_expired' }, 403);
      usedEmailTokens.add(token);
      const en = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
      const accessToken = `${en({ alg: 'HS256', typ: 'JWT' })}.${en({ sub: user.id, aud: 'authenticated', exp: 4102444800, iat: 1792972800, role: 'authenticated' })}.fixture-signature`;
      return json({
        access_token: accessToken,
        refresh_token: 'fixture-refresh',
        expires_in: 3600,
        expires_at: 4102444800,
        token_type: 'bearer',
        user,
      });
    }
    if (url.pathname.endsWith('/user')) return json(user);
    return json({});
  }
  if (!url.pathname.startsWith('/rest/v1/')) return json({ error: 'Unknown fixture path' }, 404);
  if (flags.databaseUnavailable) return json({ message: 'Fixture database unavailable' }, 503);
  const args = body as Record<string, unknown>,
    name = url.pathname.split('/').at(-1)!;
  if (name === 'a_list_collection_revision') return json(revisions().catalogue);
  if (name === 'a_list_collection_revisions')
    return json({ ...revisions(), catalogueVersion: catalogueVersion() });
  if (name === 'a_list_library_view') {
    const { library: revision } = revisions();
    if (args.p_filter === 'available') await new Promise((resolve) => setTimeout(resolve, 200));
    const { through = null, films: moved = [] } = (flags.dateChanges || {}) as {
      through?: string;
      films?: { id: string; changes: unknown[] }[];
    };
    const unseen = !!through && through > dismissedThrough;
    return json({
      ...page(args),
      revision,
      dateChanges: {
        through: unseen ? through : null,
        films: unseen
          ? moved
              .filter(({ id }) => onCalendar(id))
              .map(({ id, changes }) => ({
                movie: membership(films.find((film) => film.id === id)!),
                changes,
              }))
          : [],
      },
    });
  }
  if (name === 'a_list_dismiss_date_changes') {
    if (flags.dismissUnavailable) return json({ message: 'Fixture dismissal outage' }, 503);
    dismissedThrough = String(args.p_through);
    return json(null);
  }
  if (name === 'a_list_offline_library') {
    const { library: revision } = revisions();
    return json({
      revision,
      ...(args.p_revision === revision
        ? {}
        : { library: films.filter((m) => saved.has(m.id)).map(membership) }),
    });
  }
  if (name === 'a_list_library_page') {
    if (args.p_filter === 'available') await new Promise((resolve) => setTimeout(resolve, 200));
    return json(page(args));
  }
  if (name === 'a_list_calendar_state')
    return json(
      !deleted && args.p_token === feedToken
        ? {
            revision:
              String(saved.size) +
              String(includeRumors) +
              JSON.stringify([[...watched].sort(), [...downloaded].sort()]),
            sourcesVersion: 'fixture',
            modifiedAt: new Date().toISOString(),
            includeRumors,
          }
        : null,
    );
  if (name === 'a_list_calendar_feed')
    return json(
      !deleted && args.p_token === feedToken
        ? { movies: films.filter((m) => onCalendar(m.id)), includeRumors }
        : null,
    );
  if (name === 'a_list_export_library')
    return json({
      schemaVersion: 1,
      library: films.filter((m) => saved.has(m.id)).map(membership),
      settings: { includeReportedDates: includeRumors },
    });
  if (name === 'a_list_rotate_calendar') {
    feedToken = '22222222-2222-4222-8222-222222222222' + 'b'.repeat(32);
    return json(feedToken);
  }
  if (name === 'a_list_catalogue_snapshot')
    return flags.catalogueUnavailable
      ? json({ message: 'Catalogue fixture outage' }, 503)
      : json({
          movies: films.map((movie) => {
            const card = movieCard(movie);
            delete card.overview;
            return card;
          }),
          checkedAt: new Date().toISOString(),
        });
  if (name === 'a_list_release_history_page')
    return flags.historyUnavailable
      ? json({ message: 'History fixture outage' }, 503)
      : json(
          (flags.historyEntries as Record<string, unknown[]> | undefined)?.[String(args.p_id)] ||
            [],
        );
  if (name === 'a_list_report_lookup_context')
    return json({
      saved: true,
      misses: 0,
      profiles: [],
      nextCheckAt: new Date(Date.now() + 86400000).toISOString(),
      ...lookupState.get(String(args.p_id)),
    });
  if (name === 'a_list_record_lookup_result') {
    const previous = lookupState.get(String(args.p_id));
    if ((previous?.lookupVersion || 0) !== args.p_expected_version) return json(false);
    lookupState.set(String(args.p_id), {
      lookupVersion: Number(args.p_expected_version) + 1,
      nextCheckAt: String(args.p_after),
      outcome: args.p_attempted ? String(args.p_outcome) : previous?.outcome,
      failures: args.p_source_failure ? (previous?.failures || 0) + 1 : 0,
    });
    return json(true);
  }
  if (name === 'a_list_queue_health')
    return json({
      profiles: { due: 0 },
      announcements: { due: 0 },
      saved: { due: 0 },
      lookups: { due: 0 },
    });
  if (name === 'a_list_source_status' && flags.catalogueUnavailable)
    return json({ message: 'Catalogue fixture outage' }, 503);
  if (name === 'a_list_source_status') {
    const status = {
      catalogue: films,
      catalogue_version: catalogueVersion(),
      catalogue_success_at: new Date().toISOString(),
      last_success_at: new Date().toISOString(),
      wts_coverage: { checkedAt: new Date().toISOString(), unexplained: 0 },
      wts_profile_indexed_at: new Date().toISOString(),
      wts_profile_changes: {
        checkedAt: new Date().toISOString(),
        through: new Date().toISOString(),
      },
      failures: 0,
      source_health: {
        wts_feed: { lastSuccess: new Date().toISOString(), ok: true },
        catalogue: { lastSuccess: new Date().toISOString(), ok: true },
      },
    };
    const select = url.searchParams.get('select');
    return json(
      select && select !== '*'
        ? Object.fromEntries(
            Object.entries(status).filter(([key]) => select.split(',').includes(key)),
          )
        : status,
    );
  }
  const ids = (url.searchParams.get('id') || url.searchParams.get('movie_id') || '')
    .replace(/^in\.\(|\)$/g, '')
    .split(',');
  const id = url.searchParams.get('id')?.replace(/^eq\./, '');
  if (name === 'a_list_movies') {
    if (url.searchParams.get('select') === 'id,overview:movie->>overview') {
      if (flags.synopsisUnavailable) return json({ message: 'Synopsis fixture outage' }, 503);
      return json(
        films
          .filter((movie) => ids.includes(movie.id))
          .map((movie) => ({
            id: movie.id,
            overview: movie.overview || null,
          })),
      );
    }
    if (req.method === 'PATCH' && id) {
      const film = films.find((m) => m.id === id);
      if (film && args.movie) Object.assign(film, args.movie);
      if (typeof args.refresh_after === 'string') refreshAfter.set(id, args.refresh_after);
    }
    const selected = films
      .filter((m) => id === m.id || ids.includes(m.id))
      .map((movie) => ({
        id: movie.id,
        movie,
        refresh_after: refreshAfter.get(movie.id),
        report_lookup_after:
          lookupState.get(movie.id)?.nextCheckAt || new Date(Date.now() + 86400000).toISOString(),
        report_lookup_outcome: lookupState.get(movie.id)?.outcome,
        updated_at: '2026-10-26T00:00:00Z',
      }));
    return json(req.headers.accept?.includes('vnd.pgrst.object') ? selected[0] || null : selected);
  }
  if (name === 'a_list_accounts') {
    if (['PATCH', 'POST'].includes(req.method || '') && typeof args.include_rumors === 'boolean')
      includeRumors = args.include_rumors;
    return json(req.method === 'GET' ? account() : null);
  }
  if (name === 'a_list_library') {
    if (req.method === 'POST')
      for (const row of body as Record<string, string | null>[]) {
        const id = row.movie_id!;
        saved.add(id);
        for (const [column, dates] of shelfColumns)
          if (Object.hasOwn(row, column)) {
            if (row[column]) dates.set(id, row[column]);
            else dates.delete(id);
          }
      }
    if (req.method === 'PATCH')
      for (const [column, dates] of shelfColumns)
        if (Object.hasOwn(args, column))
          for (const item of ids)
            if (saved.has(item)) {
              if (!args[column]) dates.delete(item);
              else if (!(url.searchParams.get(column) === 'is.null' && dates.has(item)))
                dates.set(item, String(args[column]));
            }
    if (req.method === 'DELETE')
      for (const item of ids) {
        saved.delete(item);
        watched.delete(item);
        downloaded.delete(item);
      }
    return json(
      req.method === 'GET'
        ? films
            .filter(
              (m) => saved.has(m.id) && (!url.searchParams.has('movie_id') || ids.includes(m.id)),
            )
            .map((m) => ({
              movie_id: m.id,
              title: m.title,
              tracked: onCalendar(m.id),
              watched_at: watched.get(m.id) || null,
              downloaded_at: downloaded.get(m.id) || null,
              added_at: '2026-10-26T00:00:00Z',
            }))
        : null,
    );
  }
  return json({ message: 'Unknown fixture operation ' + name }, 400);
});
server.listen(4318, '127.0.0.1');
process.on('SIGTERM', () => server.close());
