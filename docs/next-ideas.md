# Next steps

## Agreed plan: rebuild three pieces, one at a time

Agreed on 24 December 2026, instead of rebuilding the app from scratch. Do them separately and in this order. Finish, release and check each one before starting the next. Update the status here as each one ships.

The release-date logic, database and calendar feed stay as they are. Pieces 2 and 3 must not change how the app looks or behaves.

1. **Refresh rules** (shipped 24 December 2026). `lib/refresh-rules.ts` states when the app reads data again, and `tests/e2e/refresh-rules.spec.ts` counts the requests. Each list keeps the revision it was read at, the library's revision covers only the caller's own films, and the offline copy downloads only when that revision moves.
2. **Main screen** (split shipped 24 December 2026; loading less at opening is next). `app/afterlight.tsx` joins the page together, and each hook owns one job: navigation (`use-collection-navigation`), unconfirmed changes (`use-optimistic-library`), library changes and Undo (`use-library-changes`), and minute checks (`use-list-refresh`). Next, load the menu, search panel, pop-ups and film details right after the page appears. Most of that code is the menu and pop-up libraries (about 35 KB of the app's 90 KB); film details and search results are about 5 KB. Keep it only if posters respond at least 0.2 seconds sooner on the slow-phone test.
3. **Main stylesheet** (not started). Split `app/afterlight.css` (2,768 lines) by component.

# Other ideas

Improvements worth considering. Nothing below is started or scheduled. Noted on 22 December 2026.

## Show dates changed since your last visit

Date changes are recorded, but only appear under "Date changes" inside each film. A short summary in the library would show saved films whose dates moved, were confirmed or were withdrawn.

- `a_list_release_history` already stores the previous and current values with a reason. The existing read, `a_list_release_history_page`, covers one film and the last 180 days.
- This needs a migration: a read across the caller's saved films, and a per-account "last seen" time, which does not exist yet.
- Leave out watched films and source-only updates. Label unconfirmed dates, and show nothing when nothing changed.
- Decide when changes count as seen: on opening the library, or when the summary is dismissed.
