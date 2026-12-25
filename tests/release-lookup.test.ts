import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { createClient } from '@supabase/supabase-js';
import type { Movie } from '../lib/model';
import type { LookupState } from '../lib/release-lookup';
registerHooks({
  resolve(s, c, n) {
    return s === 'server-only'
      ? {
          url: new URL('../node_modules/next/dist/compiled/server-only/empty.js', import.meta.url)
            .href,
          shortCircuit: true,
        }
      : n(s, c);
  },
});
const { lookupReleaseReports, refreshReportLookups } = await import('../lib/release-lookup');
const movie: Movie = {
  id: 'tt29512008',
  imdbId: 'tt29512008',
  title: 'Filipiñana',
  year: '2026',
  source: 'https://www.imdb.com/title/tt29512008/',
  poster: '',
  checkedAt: '2026-10-25T00:00:00Z',
  releases: [],
};
const rpc = () => ({ abortSignal: async () => ({ data: {}, error: null }) });
const db = { rpc } as unknown as NonNullable<Parameters<typeof lookupReleaseReports>[1]>['db'];
const empty = '<rss><channel>' + '.'.repeat(600) + '</channel></rss>';
function cache() {
  const values = new Map<string, LookupState>(),
    writes: number[] = [];
  return {
    values,
    writes,
    api: {
      async read(key: string) {
        return values.get(key) || null;
      },
      async write(key: string, value: LookupState, ttl: number) {
        values.set(key, value);
        writes.push(ttl);
      },
      async lease<T>(_key: string, _ttl: number, work: () => Promise<T>) {
        return work();
      },
    },
  };
}
test('daily title lookups cache empty results, skip complete windows, and retain short failure retries', async () => {
  const original = globalThis.fetch,
    fake = cache();
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    return new Response(empty);
  };
  try {
    assert.equal(
      (await lookupReleaseReports(movie, { db, lookupCache: fake.api })).attempted,
      true,
    );
    assert.equal(
      (await lookupReleaseReports(movie, { db, lookupCache: fake.api })).attempted,
      false,
    );
    assert.equal(requests, 1);
    assert.deepEqual(fake.writes, [86400]);
    const complete = {
      ...movie,
      releases: [
        {
          kind: 'Digital' as const,
          date: '2026-10-27',
          confidence: 'listed' as const,
          source: 'https://example.com',
          sourceName: 'Test',
        },
        {
          kind: 'Subscription' as const,
          date: '2026-11-01',
          confidence: 'listed' as const,
          source: 'https://example.com',
          sourceName: 'Test',
        },
      ],
    };
    assert.equal(
      (await lookupReleaseReports(complete, { db, lookupCache: cache().api })).outcome,
      'ineligible',
    );
    assert.equal(requests, 1);
    globalThis.fetch = async () => new Response('Unavailable', { status: 503 });
    const failed = cache();
    const result = await lookupReleaseReports(movie, { db, lookupCache: failed.api });
    assert.deepEqual(result.movie.releases, movie.releases);
    assert.equal(result.movie.releaseLookupStatus, 'unavailable');
    assert.equal(result.outcome, 'source_unavailable');
    assert.deepEqual(failed.writes, [600]);
  } finally {
    globalThis.fetch = original;
  }
});

test('cached negative checks cannot hide a window that has disappeared since the successful check', async () => {
  const original = globalThis.fetch,
    fake = cache();
  let requests = 0;
  const rental = {
    kind: 'Digital' as const,
    date: '2026-10-27',
    confidence: 'listed' as const,
    source: 'https://whentostream.com/filipinana-2026/',
    sourceName: 'When To Stream',
    filmImdbId: movie.id,
  };
  try {
    globalThis.fetch = async () => {
      requests++;
      return new Response(empty);
    };
    const dated = { ...movie, releases: [rental] };
    assert.equal(
      (await lookupReleaseReports(dated, { db, lookupCache: fake.api })).outcome,
      'no_report',
    );
    assert.equal(
      (await lookupReleaseReports(dated, { db, lookupCache: fake.api })).attempted,
      false,
    );
    assert.equal(requests, 1);
    assert.equal(
      (await lookupReleaseReports(movie, { db, lookupCache: fake.api })).attempted,
      true,
    );
    assert.equal(requests, 2);
    assert.equal(
      (await lookupReleaseReports(movie, { db, lookupCache: fake.api })).attempted,
      false,
    );
    assert.equal(requests, 2, 'An ordinary undated negative result still keeps its daily cache');
  } finally {
    globalThis.fetch = original;
  }
});
test('a film with a recorded failure gets a real check instead of an older cached answer', async () => {
  const original = globalThis.fetch,
    fake = cache();
  let requests = 0;
  const context = { failures: 0, nextCheckAt: '2026-10-01T00:00:00Z', lookupVersion: 11 };
  const recorded: { p_outcome: string; p_attempted: boolean }[] = [];
  const failing = {
    rpc: (name: string, args: { p_outcome: string; p_attempted: boolean }) => {
      if (name === 'a_list_record_lookup_result') recorded.push(args);
      const data = name === 'a_list_report_lookup_context' ? context : true;
      return { abortSignal: async () => ({ data, error: null }) };
    },
  } as unknown as NonNullable<Parameters<typeof lookupReleaseReports>[1]>['db'];
  try {
    globalThis.fetch = async () => {
      requests++;
      return new Response(`<rss><channel>${' '.repeat(600)}</channel></rss>`);
    };
    const check = () => lookupReleaseReports(movie, { db: failing, lookupCache: fake.api });
    await check();
    assert.equal((await check()).attempted, false);
    assert.equal(requests, 1);
    context.failures = 11;
    const recovered = await check();
    assert.deepEqual([recovered.attempted, recovered.outcome, requests], [true, 'no_report', 2]);
    assert.deepEqual(
      [recorded.at(-1)?.p_outcome, recorded.at(-1)?.p_attempted],
      ['no_report', true],
    );
  } finally {
    globalThis.fetch = original;
  }
});
test('already-dated films look for missing streaming windows and prefer them over repeated rental reports', async () => {
  const original = globalThis.fetch,
    fake = cache(),
    rental = {
      kind: 'Digital' as const,
      date: '2026-10-27',
      confidence: 'listed' as const,
      source: 'https://example.com',
      sourceName: 'Test',
    },
    dated = { ...movie, releases: [rental] };
  const fresh = {
    ...dated,
    releases: [
      rental,
      { ...rental, kind: 'Subscription' as const, platform: 'Netflix', date: '2026-11-03' },
    ],
  };
  globalThis.fetch = async () =>
    new Response(
      '<rss><channel>' +
        ['Digital', 'Streaming']
          .map(
            (kind, i) =>
              `<item><title>FILIPIÑANA Gets ${kind} Release Date</title><link>https://whentostream.com/film-${i}/</link><description>${i ? 'Arriving on Netflix' : 'Digital release'} on November 3, 2026.</description></item>`,
          )
          .join('') +
        '.'.repeat(600) +
        '</channel></rss>',
    );
  const fakeDb = {
    rpc,
    from() {
      const q = {
        select() {
          return q;
        },
        eq() {
          return q;
        },
        abortSignal() {
          return q;
        },
        async maybeSingle() {
          return { data: { movie: fresh }, error: null };
        },
      };
      return q;
    },
  } as unknown as typeof db;
  try {
    const result = await lookupReleaseReports(dated, {
      db: fakeDb,
      lookupCache: fake.api,
      expand: async (feed, options) => {
        assert.equal(feed[0].report.release.kind, 'Subscription');
        assert.equal(options?.expectedImdbId, movie.id);
        assert.equal(options?.checkpoint, false);
        return {
          processed: 1,
          matched: 1,
          unresolved: 0,
          changed: true,
          dryRun: false,
          durationMs: 1,
          decisions: [{ source: feed[0].report.release.source, outcome: 'matched' }],
        };
      },
    });
    assert.equal(result.attempted, true);
    assert.equal(result.movie.releases[0], rental);
    assert.equal(result.movie.releases[1].platform, 'Netflix');
    assert.equal(
      (await lookupReleaseReports(result.movie, { db: fakeDb, lookupCache: fake.api })).attempted,
      false,
    );
  } finally {
    globalThis.fetch = original;
  }
});
test('a bounded catalogue batch advances cached entries and performs at most two lookups concurrently', async () => {
  const candidates = [movie, { ...movie, id: 'tt7777777' }, { ...movie, id: 'tt8888888' }],
    updates: string[] = [],
    calls: string[] = [];
  const db = createClient('https://lookup.test', 'test', {
    auth: { persistSession: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith('/a_list_report_lookup_candidates'))
          return Response.json(candidates.map((m) => ({ id: m.id, movie: m })));
        if (url.pathname.endsWith('/a_list_checkpoint_report_lookup')) {
          const body = JSON.parse(String(init?.body));
          updates.push(body.p_id);
          assert.ok(body.p_after);
          return Response.json(null);
        }
        if (url.pathname.includes('/rpc/')) return Response.json(null);
        updates.push(url.searchParams.get('id')!);
        assert.ok(JSON.parse(String(init?.body)).report_lookup_after);
        return new Response(null, { status: 204 });
      },
    },
  });
  const result = await refreshReportLookups({
    db,
    signal: AbortSignal.timeout(5000),
    lookup: async (m) => {
      calls.push(m.id);
      return {
        movie: m,
        attempted: m.id !== movie.id,
        outcome: m.id === movie.id ? 'cached' : 'no_report',
        nextCheckAt: new Date(Date.now() + 86400_000).toISOString(),
      };
    },
  });
  assert.deepEqual(calls, [movie.id, 'tt7777777', 'tt8888888']);
  assert.equal(updates.length, 3);
  assert.equal(result.attempts, 2);
  assert.equal(result.scanned, 3);
});

test('a completed publication can be read and cached after the source deadline, within a bounded settling window', async () => {
  const original = globalThis.fetch,
    fake = cache();
  let read = false;
  globalThis.fetch = async () =>
    new Response(
      '<rss><channel><item><title>FILIPIÑANA Gets Digital Release Date</title><link>https://whentostream.com/a-film-digital/</link><description>Digital release on November 3, 2026.</description></item>' +
        '.'.repeat(600) +
        '</channel></rss>',
    );
  const fakeDb = {
    rpc,
    from() {
      const q = {
        select() {
          return q;
        },
        eq() {
          return q;
        },
        abortSignal(signal: AbortSignal) {
          assert.equal(signal.aborted, false);
          read = true;
          return q;
        },
        async maybeSingle() {
          return { data: { movie }, error: null };
        },
      };
      return q;
    },
  } as unknown as typeof db;
  try {
    const result = await lookupReleaseReports(movie, {
      db: fakeDb,
      lookupCache: fake.api,
      budgetMs: 5,
      signal: AbortSignal.timeout(1000),
      expand: async () => {
        await new Promise((resolve) => setTimeout(resolve, 15));
        return {
          processed: 1,
          matched: 1,
          unresolved: 0,
          changed: true,
          dryRun: false,
          durationMs: 15,
          decisions: [{ source: 'https://whentostream.com/a-film-digital/', outcome: 'matched' }],
        };
      },
    });
    assert.equal(read, true);
    assert.equal(result.outcome, 'matched');
    assert.deepEqual(fake.writes, [86400]);
  } finally {
    globalThis.fetch = original;
  }
});

test('native film profiles are verified before announcements and complete profiles avoid article work', async () => {
  const original = globalThis.fetch,
    fake = cache();
  const profileUrl = 'https://whentostream.com/filipinana-2026/';
  const feed =
    '<rss><channel><item><title>Filipiñana (2026)</title><link>' +
    profileUrl +
    '</link></item><item><title>FILIPIÑANA Gets Digital Release Date</title><link>https://whentostream.com/film-digital/</link><description>Digital release on November 3, 2026.</description></item>' +
    '.'.repeat(600) +
    '</channel></rss>';
  const page =
    '<link rel="canonical" href="' +
    profileUrl +
    '"><article id="post-7001"><h1>Filipiñana (2026)</h1><p>VOD Release Date: October 27, 2026</p><p>SVOD Release Date: November 1, 2026 (Netflix)</p></article>' +
    '.'.repeat(600);
  const calls: string[] = [];
  let current = movie,
    expansions = 0;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(String(url).includes('/feed/') ? feed : page);
  };
  const fakeDb = {
    rpc,
    from() {
      const q = {
        select() {
          return q;
        },
        eq() {
          return q;
        },
        abortSignal() {
          return q;
        },
        async maybeSingle() {
          return { data: { movie: current }, error: null };
        },
      };
      return q;
    },
  } as unknown as typeof db;
  try {
    const result = await lookupReleaseReports(movie, {
      db: fakeDb,
      lookupCache: fake.api,
      expand: async (entries, options) => {
        expansions++;
        assert.equal(entries.length, 1, 'A profile supplies its windows in a single publication');
        assert.equal(entries[0].report.release.source, profileUrl);
        assert.equal(options?.sourcePages?.get(profileUrl), page);
        current = {
          ...movie,
          releases: [
            {
              kind: 'Digital',
              date: '2026-10-27',
              confidence: 'listed',
              source: profileUrl,
              sourceName: 'When To Stream',
              filmImdbId: movie.id,
            },
            {
              kind: 'Subscription',
              date: '2026-11-01',
              platform: 'Netflix',
              confidence: 'listed',
              source: profileUrl,
              sourceName: 'When To Stream',
              filmImdbId: movie.id,
            },
          ],
        };
        return {
          processed: 1,
          matched: 1,
          unresolved: 0,
          changed: true,
          dryRun: false,
          durationMs: 1,
          decisions: [{ source: profileUrl, outcome: 'matched' }],
        };
      },
    });
    assert.equal(result.outcome, 'matched');
    assert.equal(expansions, 1);
    assert.equal(calls.length, 2);
    assert.equal(result.movie.releases.length, 2);
  } finally {
    globalThis.fetch = original;
  }
});

test('a TBA or unresolved native profile falls back to matching announcements within the same request budget', async () => {
  const original = globalThis.fetch;
  const profileUrl = 'https://whentostream.com/filipinana-2026/';
  const articleUrl = 'https://whentostream.com/film-digital/';
  const feed = `<rss><channel><item><title>Filipiñana (2026)</title><link>${profileUrl}</link></item><item><title>FILIPIÑANA Gets Digital Release Date</title><link>${articleUrl}</link><description>Digital release on November 3, 2026.</description></item>${'.'.repeat(600)}</channel></rss>`;
  try {
    for (const unresolved of [false, true]) {
      const calls: string[] = [];
      const page = `<link rel="canonical" href="${profileUrl}"><article id="post-7001"><h1>Filipiñana (2026)</h1><p>VOD Release Date: ${unresolved ? 'October 27, 2026' : 'TBA'}</p></article>${'.'.repeat(600)}`;
      globalThis.fetch = async (url) => new Response(String(url).includes('/feed/') ? feed : page);
      const result = await lookupReleaseReports(movie, {
        db,
        lookupCache: cache().api,
        expand: async (entries) => {
          calls.push(entries[0].report.release.source);
          return {
            processed: 1,
            matched: 0,
            unresolved: 1,
            changed: false,
            dryRun: false,
            durationMs: 1,
            decisions: [
              { source: entries[0].report.release.source, outcome: 'insufficient_evidence' },
            ],
          };
        },
      });
      assert.deepEqual(calls, unresolved ? [profileUrl, articleUrl] : [articleUrl]);
      assert.equal(result.outcome, 'unresolved');
      assert.equal(result.movie.releaseLookupStatus, 'unresolved');
    }
  } finally {
    globalThis.fetch = original;
  }
});

test('profile outages receive short retries and identified series never trigger lookups', async () => {
  const original = globalThis.fetch,
    fake = cache();
  let calls = 0;
  globalThis.fetch = async (url) => {
    calls++;
    return String(url).includes('/feed/')
      ? new Response(
          `<rss><channel><item><title>Filipiñana (2026)</title><link>https://whentostream.com/filipinana-2026/</link></item>${'.'.repeat(600)}</channel></rss>`,
        )
      : new Response('Unavailable', { status: 503 });
  };
  try {
    const result = await lookupReleaseReports(movie, { db, lookupCache: fake.api });
    assert.equal(result.outcome, 'source_unavailable');
    assert.deepEqual(fake.writes, [600]);
    assert.equal(calls, 2);
    const cached = await lookupReleaseReports(movie, { db, lookupCache: fake.api });
    assert.equal(cached.outcome, 'cached');
    assert.equal(cached.movie.releaseLookupStatus, 'unavailable');
    assert.equal(calls, 2);
    assert.equal(
      (await lookupReleaseReports({ ...movie, mediaType: 'series' }, { db, lookupCache: fake.api }))
        .outcome,
      'ineligible',
    );
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = original;
  }
});

test('announcements fill an absent subscription window without replacing a verified profile VOD date', async () => {
  const original = globalThis.fetch;
  const profileUrl = 'https://whentostream.com/filipinana-2026/',
    digitalUrl = 'https://whentostream.com/film-digital/',
    subscriptionUrl = 'https://whentostream.com/film-streaming/';
  const feed = `<rss><channel><item><title>Filipiñana (2026)</title><link>${profileUrl}</link></item><item><title>FILIPIÑANA Gets Digital Release Date</title><link>${digitalUrl}</link><description>Digital release on November 3, 2026.</description></item><item><title>FILIPIÑANA Gets Streaming Release Date</title><link>${subscriptionUrl}</link><description>Arriving on Netflix on November 10, 2026.</description></item>${'.'.repeat(600)}</channel></rss>`;
  const page = `<link rel="canonical" href="${profileUrl}"><article id="post-7001"><h1>Filipiñana (2026)</h1><p>VOD Release Date: October 27, 2026</p><p>SVOD Release Date: TBA</p></article>${'.'.repeat(600)}`;
  let current = movie;
  const calls: string[] = [];
  const fakeDb = {
    rpc,
    from() {
      const q = {
        select() {
          return q;
        },
        eq() {
          return q;
        },
        abortSignal() {
          return q;
        },
        async maybeSingle() {
          return { data: { movie: current }, error: null };
        },
      };
      return q;
    },
  } as unknown as typeof db;
  globalThis.fetch = async (url) => new Response(String(url).includes('/feed/') ? feed : page);
  try {
    const result = await lookupReleaseReports(movie, {
      db: fakeDb,
      lookupCache: cache().api,
      expand: async (entries) => {
        assert.equal(entries.length, 1);
        const r = entries[0].report.release;
        calls.push(r.source);
        current = { ...current, releases: [...current.releases, { ...r, filmImdbId: movie.id }] };
        return {
          processed: 1,
          matched: 1,
          unresolved: 0,
          changed: true,
          dryRun: false,
          durationMs: 1,
          decisions: [{ source: r.source, outcome: 'matched' }],
        };
      },
    });
    assert.deepEqual(calls, [profileUrl, subscriptionUrl]);
    assert.deepEqual(
      result.movie.releases.map((r) => [r.kind, r.date]),
      [
        ['Digital', '2026-10-27'],
        ['Subscription', '2026-11-10'],
      ],
    );
  } finally {
    globalThis.fetch = original;
  }
});
test('a stale feed year cannot veto the current native profile before credit verification', async () => {
  const original = globalThis.fetch;
  const source = 'https://whentostream.com/filipinana-2026/';
  globalThis.fetch = async (url) =>
    new Response(
      String(url).includes('/feed/')
        ? `<rss><channel><item><title>Filipiñana (2025)</title><link>${source}</link></item>${'.'.repeat(600)}</channel></rss>`
        : `<link rel="canonical" href="${source}"><article id="post-7001"><h1>Filipiñana (2026)</h1><p>VOD Release Date: October 27, 2026</p></article>${'.'.repeat(600)}`,
    );
  let attempted = false;
  try {
    const result = await lookupReleaseReports(movie, {
      db,
      lookupCache: cache().api,
      expand: async (entries) => {
        attempted = true;
        assert.equal(entries[0].report.year, '2026');
        return {
          processed: 1,
          matched: 0,
          unresolved: 1,
          changed: false,
          dryRun: false,
          durationMs: 1,
          decisions: [{ source, outcome: 'insufficient_evidence' }],
        };
      },
    });
    assert.equal(attempted, true);
    assert.equal(result.outcome, 'unresolved');
  } finally {
    globalThis.fetch = original;
  }
});

test('unverified native records establish their explicit IMDb identity with a row-version guard before WTS search', async () => {
  const original = globalThis.fetch;
  const native: Movie = {
    ...movie,
    id: '123',
    imdbId: undefined,
    source: 'https://www.dvdsreleasedates.com/movies/123/filipinana',
  };
  const version = movie.checkedAt;
  let saved = false,
    searches = 0;
  const db = createClient('https://bootstrap.test', 'test', {
    auth: { persistSession: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        if (init?.method === 'PATCH') {
          assert.equal(url.searchParams.get('updated_at'), `eq.${version}`);
          const value = JSON.parse(String(init.body)).movie as Movie;
          assert.equal(value.id, native.id);
          assert.equal(value.imdbId, movie.id);
          assert.ok(value.identityVerifiedAt);
          saved = true;
          return Response.json({ movie: value });
        }
        return Response.json({ movie: native, updated_at: version });
      },
    },
  });
  globalThis.fetch = async (url) => {
    if (String(url) === native.source)
      return new Response(
        `<link rel="canonical" href="${native.source}"><h1>Filipiñana (2026)</h1><a itemprop="sameAs" href="https://www.imdb.com/title/${movie.id}/">IMDb</a>${'.'.repeat(600)}`,
      );
    assert.ok(saved, 'WTS lookup must follow the guarded primary identity write');
    searches++;
    return new Response(empty);
  };
  try {
    const result = await lookupReleaseReports(native, { db, lookupCache: cache().api });
    assert.equal(result.outcome, 'no_report');
    assert.equal(result.movie.imdbId, movie.id);
    assert.equal(searches, 1);
  } finally {
    globalThis.fetch = original;
  }
});

test('catalogue sweep keeps at most two lookups active and stops dispatch after its deadline', async () => {
  const candidates = Array.from({ length: 8 }, (_, i) => ({ ...movie, id: `tt${7000000 + i}` }));
  const controller = new AbortController();
  let active = 0,
    peak = 0,
    calls = 0;
  const db = createClient('https://sweep.test', 'test', {
    auth: { persistSession: false },
    global: {
      fetch: async (input) =>
        new URL(String(input)).pathname.endsWith('/a_list_report_lookup_candidates')
          ? Response.json(candidates.map((m) => ({ id: m.id, movie: m })))
          : Response.json(null),
    },
  });
  await refreshReportLookups({
    db,
    signal: controller.signal,
    lookup: async (m) => {
      active++;
      calls++;
      peak = Math.max(active, peak);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      controller.abort();
      return { movie: m, attempted: false, outcome: 'busy' };
    },
  });
  assert.equal(calls, 2);
  assert.equal(peak, 2);
});

test('old unsaved negatives back off, but saved/recent films stay daily', async () => {
  const { lookupCadence } = await import('../lib/release-lookup');
  const old = { ...movie, year: '2020' };
  assert.equal(lookupCadence(old, false, 0), 2 * 86400);
  assert.equal(lookupCadence(old, false, 1), 4 * 86400);
  assert.equal(lookupCadence(old, false, 4), 7 * 86400);
  assert.equal(lookupCadence(old, true, 4), 86400);
  assert.equal(lookupCadence(movie, false, 4, Date.parse('2026-11-02')), 86400);
});

test('lookup failure diagnostics identify the film and category without logging credentials or private URLs', async () => {
  const originalFetch = globalThis.fetch,
    originalWarn = console.warn;
  const logs: string[] = [];
  globalThis.fetch = async () => {
    throw new Error('HTTP 503 https://private.invalid/feed?token=do-not-log');
  };
  console.warn = (message) => {
    logs.push(String(message));
  };
  try {
    const result = await lookupReleaseReports(movie, { db, lookupCache: cache().api });
    assert.equal(result.outcome, 'source_unavailable');
    assert.deepEqual(result.movie.releases, movie.releases);
    const diagnostic = logs
      .map((line) => JSON.parse(line))
      .find((log) => log.event === 'release_lookup_deferred');
    assert.equal(diagnostic.movieId, movie.id);
    assert.equal(diagnostic.stage, 'profile');
    assert.equal(diagnostic.category, 'http_error');
    assert.equal(diagnostic.status, 503);
    assert.doesNotMatch(logs.join('\n'), /private\.invalid|do-not-log/);
  } finally {
    globalThis.fetch = originalFetch;
    console.warn = originalWarn;
  }
});

test('a native mini-series is positively excluded before release parsing, never searched in WTS and not retried as a movie', async () => {
  const original = globalThis.fetch;
  const native = {
    ...movie,
    id: '8078',
    imdbId: undefined,
    title: 'The Night Manager',
    year: '2016',
    source: 'https://www.dvdsreleasedates.com/movies/8078/the-night-manager',
  };
  const checkpoints: Record<string, unknown>[] = [];
  let stored: Movie = native;
  const db = createClient('https://database.example.invalid', 'fixture-key', {
    auth: { persistSession: false },
    global: {
      fetch: async (input, init) => {
        const url = String(input);
        if (url.includes('a_list_report_lookup_context'))
          return Response.json({ lookupVersion: 0 });
        if (url.includes('a_list_record_lookup_result')) {
          checkpoints.push(JSON.parse(String(init?.body)));
          return Response.json(true);
        }
        if (init?.method === 'PATCH') {
          stored = JSON.parse(String(init.body)).movie;
          return Response.json({ movie: stored });
        }
        return Response.json({ movie: stored, updated_at: '2026-11-13T12:00:00Z' });
      },
    },
  });
  try {
    globalThis.fetch = async (input) => {
      assert.equal(String(input), native.source);
      return new Response(
        `<link rel='canonical' href='${native.source}'><h1>The Night Manager (TV Mini-Series 2016)</h1><a itemprop='sameAs' href='https://www.imdb.com/title/tt1399664/'>IMDb</a><!--${'.'.repeat(600)}-->`,
      );
    };
    const result = await lookupReleaseReports(native, { db, lookupCache: cache().api });
    assert.equal(result.outcome, 'ineligible');
    assert.equal(stored.mediaType, 'series');
    assert.deepEqual(stored.releases, []);
    assert.equal(checkpoints[0].p_source_failure, false);
    assert.equal(checkpoints[0].p_outcome, 'ineligible');
  } finally {
    globalThis.fetch = original;
  }
});

test('durable lookup backoff survives an empty cache and cache-write failures retain successful checks', async () => {
  const original = globalThis.fetch;
  let requests = 0;
  const state = {
    lookupVersion: 2,
    outcome: 'source_unavailable',
    failures: 3,
    nextCheckAt: new Date(Date.now() + 3600000).toISOString(),
  };
  const db = {
    rpc: () => ({ abortSignal: async () => ({ data: state, error: null }) }),
  } as unknown as NonNullable<Parameters<typeof lookupReleaseReports>[1]>['db'];
  try {
    globalThis.fetch = async () => {
      requests++;
      return new Response(empty);
    };
    assert.equal(
      (await lookupReleaseReports(movie, { db, lookupCache: cache().api })).attempted,
      false,
    );
    assert.equal(requests, 0);
    const result = await lookupReleaseReports(movie, {
      db,
      force: true,
      persist: false,
      lookupCache: {
        ...cache().api,
        write: async () => {
          throw Error('Unavailable cache');
        },
      },
    });
    assert.equal(result.outcome, 'no_report');
    assert.equal(requests, 1);
  } finally {
    globalThis.fetch = original;
  }
});
