# Next ideas

Improvements worth considering. Nothing here is started or scheduled. Noted on 22 December 2026.

## Save films straight from search results

Adding several films means searching, opening details, saving and closing, once per film. A save control on each search result would remove most of those steps.

- Results are `role="option"` rows in a listbox (`components/movie-search.tsx`), which cannot contain a nested button. This needs a different accessible pattern, a keyboard way to save, and Enter still opening details.
- Reuse the existing save path so pending, failed and saved states match the cards.
- Keep the panel open after a save, so the next search can start at once.

## Show dates changed since your last visit

Date changes are recorded, but only appear under "Date changes" inside each film. A short summary in the library would show saved films whose dates moved, were confirmed or were withdrawn.

- `a_list_release_history` already stores the previous and current values with a reason. The existing read, `a_list_release_history_page`, covers one film and the last 180 days.
- This needs a migration: a read across the caller's saved films, and a per-account "last seen" time, which does not exist yet.
- Leave out watched films and source-only updates. Label unconfirmed dates, and show nothing when nothing changed.
- Decide when changes count as seen: on opening the library, or when the summary is dismissed.
