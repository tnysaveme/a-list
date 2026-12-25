import type { MovieResponse } from '../../../lib/api-contract';
import { ConfigurationError } from '../../../lib/configuration';
import { getUser } from '../../../lib/auth';
import {
  collectionRevisions,
  initializeLibrary,
  context,
  getCatalogue,
  getLibraryPage,
  getMovie,
  searchMovies,
  searchStored,
  updateLibrary,
  updateSettings,
  dismissDateChanges,
  getCalendarFeed,
} from '../../../lib/data';
import { pageOptions } from '../../../lib/pagination';
import { feedResponse } from '../../../lib/feed-cache';
import { throttle, clientAddress, recordObservation } from '../../../lib/infrastructure';
import { sameOrigin } from '../../../lib/request-origin';
import { beforeDeadline } from '../../../lib/request-deadline';
import { after } from 'next/server';
import {
  InvalidRequest,
  dateChangesInput,
  settingsInput,
  libraryInput,
} from '../../../lib/api-validation';
import { validMovieId } from '../../../lib/model';
import { exportLibrary, privacyAction } from '../../../lib/privacy-api';
import { isShelfAction, MovieOnlyError, readLibraryState } from '../../../lib/library-mutations';
import { checked } from '../../../lib/db-result';
import { offlineMovies } from '../../../lib/offline-library';
import { validRevision } from '../../../lib/refresh-rules';
import { requestObservation } from '../../../lib/observations';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
async function handle(request: Request, deadline?: { signal: AbortSignal; endsAt: number }) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\//, '');
  try {
    if (request.method === 'GET' && /^feed\/[a-f0-9-]{68}\.ics$/.test(path)) {
      const checks = await Promise.all([
        throttle('feedIp', clientAddress(request)),
        throttle('feed', path),
      ]);
      const blocked = checks.find(Boolean);
      if (blocked) return blocked;
      const feed = await getCalendarFeed(path.slice(5, -4));
      if (!feed) return new Response('Calendar not found', { status: 404 });
      return feedResponse(request, feed);
    }
    const user = await getUser();
    if (!user) return json({ error: 'Sign in to open your personal library.' }, 401);
    const blocked = await throttle('api', user.id);
    if (blocked) return blocked;
    deadline?.signal.throwIfAborted();
    const ctx = await context(user.id);
    if (request.method === 'GET' && path === 'library/offline') {
      const held = url.searchParams.get('revision');
      const copy = checked(
        await ctx.db
          .rpc('a_list_offline_library', {
            p_revision: held && validRevision(held) ? held : null,
          })
          .abortSignal(deadline?.signal || AbortSignal.timeout(10000)),
      );
      return json({
        owner: user.id,
        syncedAt: new Date().toISOString(),
        revision: copy.revision,
        ...(copy.library ? { movies: offlineMovies(copy.library) } : { unchanged: true }),
      });
    }
    if (request.method === 'GET' && path === 'revision') {
      const { library, catalogue } = await collectionRevisions(ctx);
      return json({ revision: catalogue, library });
    }
    if (request.method === 'GET' && path === 'account/export')
      return exportLibrary(ctx, user.email);
    if (request.method === 'GET' && path === 'library/membership') {
      const ids = [...new Set((url.searchParams.get('ids') || '').split(','))];
      if (ids.length > 100 || ids.some((id) => !validMovieId(id)))
        return json({ error: 'Choose up to 100 valid films.' }, 400);
      return json(await readLibraryState(ctx.db, ctx.userId, ids));
    }
    if (request.method === 'GET' && path === 'catalogue') {
      let options;
      try {
        options = pageOptions(url);
      } catch {
        return json({ error: 'Invalid catalogue page' }, 400);
      }
      if (options.sort === 'added' || ['watched', 'downloaded'].includes(options.filter))
        return json({ error: 'Invalid catalogue page' }, 400);
      return json(await getCatalogue(ctx, options));
    }
    if (request.method === 'GET' && path === 'library') {
      let options;
      try {
        options = pageOptions(url);
      } catch {
        return json({ error: 'Invalid library page' }, 400);
      }
      return json(await getLibraryPage(ctx, options));
    }
    if (request.method === 'GET' && path === 'search/stored') {
      const query = (url.searchParams.get('q') || '').trim().slice(0, 50);
      return json({ movies: query.length < 2 ? [] : await searchStored(ctx, query) });
    }
    if (request.method === 'GET' && path === 'search') {
      const limited = await throttle('search', user.id);
      if (limited) return limited;
      const query = (url.searchParams.get('q') || '').trim().slice(0, 50);
      return json({
        movies:
          query.length < 2
            ? []
            : await searchMovies(
                ctx,
                query,
                deadline?.signal,
                deadline ? Math.max(1, deadline.endsAt - Date.now()) : undefined,
              ),
      });
    }
    const history = path.match(/^movie\/([0-9]{1,8}|tt[0-9]{7,10})\/history$/);
    if (request.method === 'GET' && history)
      return json({
        entries:
          checked(
            await ctx.db
              .rpc('a_list_release_history_page', { p_id: history[1] })
              .abortSignal(AbortSignal.timeout(1500)),
          ) || [],
      });
    if (request.method === 'GET' && path.startsWith('movie/') && validMovieId(path.slice(6))) {
      const movie = await getMovie(ctx, path.slice(6), url.searchParams.get('cached') === 'true');
      return movie
        ? json({ movie } satisfies MovieResponse)
        : json({ error: 'This film could not be found.' }, 404);
    }
    if (request.method !== 'POST') return json({ error: 'Not found' }, 404);
    if (!sameOrigin(request))
      return json({ error: 'This request must come from your library.' }, 403);
    if (Number(request.headers.get('content-length') || 0) > 10000)
      return json({ error: 'Request too large' }, 413);
    const raw = await request.text();
    if (raw.length > 10000) return json({ error: 'Request too large' }, 413);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ error: 'Invalid request' }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return json({ error: 'Invalid request' }, 400);
    const privacy = await privacyAction(ctx, user, path, body);
    if (privacy) return privacy;
    if (path === 'init') return json(await initializeLibrary(ctx));
    if (path === 'settings') {
      await updateSettings(ctx, settingsInput(body));
      return json({ ok: true });
    }
    if (path === 'date-changes') {
      await dismissDateChanges(ctx, dateChangesInput(body));
      return json({ ok: true });
    }
    if (path !== 'library') return json({ error: 'Not found' }, 404);
    if (body.action === 'untrack')
      return json(
        {
          error:
            'Calendar dates follow your library. Remove a film from your library to remove its events.',
        },
        409,
      );
    const input = libraryInput(body);
    await updateLibrary(ctx, input.action, input.ids, input);
    if (isShelfAction(input.action))
      return json({ ok: true, ...(await readLibraryState(ctx.db, ctx.userId, input.ids)) });
    return json({ ok: true });
  } catch (error) {
    if (error instanceof ConfigurationError) {
      console.error(JSON.stringify({ event: 'configuration_missing', keys: error.missing }));
      return json({ error: 'A-List needs configuration. Please check the server setup.' }, 503);
    }
    if (error instanceof InvalidRequest) return json({ error: error.message }, 400);
    if (error instanceof MovieOnlyError) return json({ error: error.message }, 400);
    console.error('A-List request:', error instanceof Error ? error.message : 'Request failed');
    return json(
      {
        error: 'A-List could not complete this request. Please try again shortly.',
      },
      503,
    );
  }
}
async function observed(request: Request) {
  const started = performance.now();
  const search = new URL(request.url).pathname === '/api/search';
  const deadline = search
    ? {
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(7000)]),
        endsAt: Date.now() + 7000,
      }
    : undefined;
  const work = handle(request, deadline);
  const response = deadline
    ? await beforeDeadline(work, deadline.signal).catch(() =>
        json({ error: 'Search took too long. Please try again.' }, 503),
      )
    : await work;
  const url = new URL(request.url);
  const family = url.pathname.endsWith('/history')
    ? 'release_history'
    : url.pathname === '/api/search/stored'
      ? 'stored_search'
      : url.pathname.split('/')[2];
  const poll = url.searchParams.get('cached') === 'true';
  const durationMs = Math.round(performance.now() - started);
  console.log(
    JSON.stringify({
      event: 'api_request',
      family,
      mode: poll ? 'poll' : 'stored',
      status: response.status,
      durationMs,
    }),
  );
  after(() => {
    const observation = requestObservation(family, poll, response.status, durationMs);
    return recordObservation(observation.counters, observation.timings);
  });
  return response;
}
export const GET = observed;
export const POST = observed;
