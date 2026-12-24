# Next steps

## Agreed plan: rebuild three pieces, one at a time

Agreed on 24 December 2026, instead of rebuilding the app from scratch. Do them separately and in this order. Finish, release and check each one before starting the next. Update the status here as each one ships.

The release-date logic, database and calendar feed stay as they are. Pieces 2 and 3 must not change how the app looks or behaves.

1. **Refresh rules** (not started). One clear set of rules for when the app reloads data, in place of the separate triggers in `hooks/use-library.ts`, `hooks/use-catalogue.ts`, `app/afterlight.tsx` and `components/offline-client.tsx`. Seen in the browser test app on 23 December 2026:
   - Marking a film watched downloads the whole offline copy twice.
   - Opening a saved film reloads the library list.
   - The first check after opening the app or switching sections reloads the list even when nothing changed, because `revisionRefresh` starts without a known revision.
2. **Main screen** (not started). Split `app/afterlight.tsx` (1,655 lines), which handles the library, Discover, selection, Undo and refreshing together. Load film details and search after the page appears: about 60% of the 240 KB of code on the library page is unused at opening, though part of that is the framework.
3. **Main stylesheet** (not started). Split `app/afterlight.css` (2,768 lines) by component.

# Other ideas

Improvements worth considering. Nothing below is started or scheduled. Noted on 22 December 2026.

## Show dates changed since your last visit

Date changes are recorded, but only appear under "Date changes" inside each film. A short summary in the library would show saved films whose dates moved, were confirmed or were withdrawn.

- `a_list_release_history` already stores the previous and current values with a reason. The existing read, `a_list_release_history_page`, covers one film and the last 180 days.
- This needs a migration: a read across the caller's saved films, and a per-account "last seen" time, which does not exist yet.
- Leave out watched films and source-only updates. Label unconfirmed dates, and show nothing when nothing changed.
- Decide when changes count as seen: on opening the library, or when the summary is dismissed.
