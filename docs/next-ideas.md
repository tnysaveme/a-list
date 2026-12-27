# Next steps

## Agreed plan: rebuild three pieces, one at a time

Agreed on 24 December 2026, instead of rebuilding the app from scratch. Do them separately and in this order. Finish, release and check each one before starting the next. Update the status here as each one ships.

The release-date logic, database and calendar feed stay as they are. Pieces 2 and 3 must not change how the app looks or behaves.

1. **Refresh rules** (shipped 24 December 2026). `lib/refresh-rules.ts` states when the app reads data again, and `tests/e2e/refresh-rules.spec.ts` counts the requests. Each list keeps the revision it was read at, the library's revision covers only the caller's own films, and the offline copy downloads only when that revision moves.
2. **Main screen** (shipped 25 December 2026). `app/afterlight.tsx` joins the page together, and each hook owns one job: navigation (`use-collection-navigation`), unconfirmed changes (`use-optimistic-library`), library changes and Undo (`use-library-changes`), and minute checks (`use-list-refresh`). `components/deferred.ts` lists the code that loads after the page: `sheets` (film details, calendar, About) and `popovers` (menu, search results, poster previews). Import those components only through it, or their libraries return to the first load. On the slow-phone test, posters respond after 2.4 seconds instead of 2.8.
3. **Main stylesheet** (shipped 25 December 2026). `app/afterlight.css` and `app/cinema.css` are gone. Each component's styles sit in the file named after it, and shared pieces are in `app/styles`. `app/globals.css` lists them in the order they apply; when two rules are equally specific, the later file wins, so check that order before moving a rule. `app/interactions.css` keeps the hover, press and disabled rules every control shares, and loads last. A small follow-up stacks the film sheet's actions when large text would push their labels together.

## Interface polish

Asked for on 25 December 2026, after the three pieces, and allowed to change the look. `design.md` describes the result: one glass bar with the section tabs in it (floating at the bottom on phones), larger titles, filled capsules instead of outlined boxes, a near-black dark theme, slower and softer motion, and a poster that travels from its card into the film's details. `tests/e2e/site-feel.spec.ts` covers the new behaviour. Opening a film used to restyle the whole page three times; it now does so once.

## Moving between lists

Asked for on 25 December 2026. Before this, every switch blanked the list for a few frames, the first visit to Discover waited behind placeholders, and each section reopened at its top.

- **Blending:** `lib/content-ghosts.ts` keeps a copy of the outgoing content on screen while the new content fades in over it. Copies hold only the films in view, ignore touches, are hidden from assistive technology and disappear at a key press. In tests, scope selectors to `#main` so they never match a copy.
- **Reading ahead:** `hooks/use-preloaded-lists.ts` reads Discover and the shelves that hold films once the page is idle, and again after a change clears them. Data Saver turns it off, and tests that hold back a list's requests use that (`tests/e2e/data-saver.ts`).
- **Showing remembered lists:** rules 6 and 7 in `lib/refresh-rules.ts`. A list read earlier the same day opens at once and is then checked.
- **Keeping your place:** `hooks/use-section-scroll.ts` remembers the scroll position of My Library and Discover. The open section's own tab still leads to the top.
- **Leaving Privacy:** `components/home-link.tsx` shows the main screen's outline from the tap until it opens. The browser's Back button also brings the library up to date now; it used to show it as it was before any changes for up to a minute.

`tests/e2e/page-switching.spec.ts` covers all of this.

## Dates changed since your last visit

Asked for on 25 December 2026. A Dates Changed panel above This Week lists the To Watch films whose dates moved, arrived, were confirmed or were withdrawn since the viewer last dismissed it.

- **What counts:** `a_list_date_changes` compares each release's date before and after the whole period, so a date that moved and moved back shows nothing. Changes of source or service, and dates that had already passed and still have, are left out. It starts from the day a film was saved and looks back 30 days at most.
- **When it goes:** `a_list_accounts.date_changes_seen_at` moves to the newest change the viewer was shown, so one that arrives meanwhile still appears later. It is not part of the library's revision, so dismissing reloads nothing, and other devices follow at their next library read.
- **Steady page:** the changes travel with every library read, so the panel is in the first HTML. Changes that arrive while the page is in view wait until the viewer leaves and returns to it.

`tests/date-changes-database.test.ts` and `tests/e2e/date-changes.spec.ts` cover this.

## Card wording

Asked for on 26 December 2026. Cards say only when a film can be watched. List rows and previews add the streaming service. No card says Digital, PVOD or "rent or buy", and neither do search results, This Week, Next on Your Horizon or Dates Changed. `lib/card-release.ts` holds the rules, and `design.md` describes them.

A film's preview opens on hover or when someone tabs to its poster. Focus that a closing dialog hands back no longer opens it (27 December 2026); `tests/e2e/library.spec.ts` covers each way out of film details.

## Home-release estimates

Asked for on 27 December 2026. `lib/theatrical.ts` holds the rules.

- **More theatre dates:** `parseDetail` keeps the US theatre date on a film's own page. The yearly list files every opening under its week's Friday, so within one week the page's day wins (`openingDay` in `lib/model.ts`).
- **Narrower wording:** an estimate names early, mid or late in a month. Over 166 films that opened from January to October 2026, the 18–46 day window put this way was right for 91%, against 96% for whole months, and spans 38 days instead of 56. Naming only the likeliest part was right for 40%, so it stays a range.
- **Left out on purpose:** films without a US theatre date, series, and films past the window get no estimate. Rentals moving to streaming take anywhere from 5 to 20 weeks, too loose to guess.

## One record for each film

Asked for on 27 December 2026. 50 films were stored twice: search had saved them under their IMDb number, and the main source's own record later gained the same number. Discover shows the main record, so a film saved under the other looked unsaved there and could miss its theatre date.

- **Joining them:** `a_list_merge_duplicate_films` moves every save, its dates and the release evidence to the main source's record, then deletes the copy. It joins only verified identities, and leaves two main-source records with one IMDb number alone.
- **Keeping it so:** the refresh job runs it first, every ten minutes, because a new pair can appear whenever a film found by search is later listed by the main source.
- **Old numbers still work:** `lib/film-ids.ts` finds the joined record for a tab, an Undo or a cached search that holds the copy's number.

`tests/duplicate-films-database.test.ts` and `tests/film-ids.test.ts` cover this.

The same day: the wordmark opens My Library, or Discover while nothing is saved; film details name the checked day once; search results keep each date on one line; Calendar Settings opens with one sentence; and every page shows the offline library without a connection, not only the main one.

# Other ideas

Nothing is waiting here.
