'use client';
import { releaseDay } from '../lib/release-day';

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { CalendarDays, Search, UserRound, X } from 'lucide-react';
import './app-header.css';
import { Wordmark } from './wordmark';
import { useFilmSearch } from '../hooks/use-film-search';
import { withShelf, type ShelfDates } from '../lib/library-shelf';
import { keepShown, searchMatches } from '../lib/search-results';
import type { Movie } from '../lib/model';
import { popovers } from './deferred';

const noFilms: Movie[] = [];
const noIds = new Set<string>();
/** The highlighted result, and whether its save button is highlighted instead of the film. */
const noCursor = { index: -1, save: false };
type HeaderMembership = Record<string, { saved: boolean; at: number } & Partial<ShelfDates>>;
const emptyMembership: HeaderMembership = {};

const noSubscription = () => () => {};
const searchShortcut = () => (/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K');

type AppHeaderProps = {
  /** The switch between the app's two sections. */
  navigation?: ReactNode;
  currentDay?: string;
  ready: boolean;
  onHome: () => void;
  catalogue: Movie[];
  library?: Movie[];
  savedIds: Set<string>;
  pendingIds?: Set<string>;
  membership?: HeaderMembership;
  onSelectMovie: (movie: Movie) => void;
  onSave: (movie: Movie) => void;
  onRemove: (movie: Movie) => void;
  onCalendar: () => void;
  onAccount: () => void;
  onAbout: () => void;
};

export function AppHeader({
  navigation,
  currentDay = releaseDay(),
  ready,
  onHome,
  catalogue,
  library = noFilms,
  savedIds,
  pendingIds = noIds,
  membership = emptyMembership,
  onSelectMovie,
  onSave,
  onRemove,
  onCalendar,
  onAccount,
  onAbout,
}: AppHeaderProps) {
  const shortcut = useSyncExternalStore(noSubscription, searchShortcut, () => '⌘ K');
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialogHandoff, setDialogHandoff] = useState(false);
  const [keyboardInput, setKeyboardInput] = useState(true);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const search = useFilmSearch();
  const {
    searching,
    setSearching,
    query,
    results,
    resultsQuery,
    resultsAt,
    searchRef,
    changeQuery,
    closeSearch: endSearch,
  } = search;
  const panels = popovers.use(searching || menuOpen);
  const resultsId = useId();
  const [cursor, setCursor] = useState(noCursor);
  const term = query.trim().toLowerCase();
  /** The list as it stood when a film in it was last saved or removed. */
  const [held, setHeld] = useState<{ term: string; films: Movie[]; id: string } | null>(null);
  const acted = searching && held?.term === term ? held : null;
  const matches = useMemo(() => {
    if (!searching) return [];
    const found = searchMatches(
      catalogue,
      resultsQuery === term ? results : [],
      query,
      currentDay,
      library,
    );
    const local = new Set(
      found
        .filter((movie) => !results.some((result) => result.id === movie.id))
        .map((movie) => movie.id),
    );
    // Loaded films already carry confirmed changes; search responses may predate them.
    return (acted ? keepShown(found, acted.films) : found).map((movie) =>
      membership[movie.id] && membership[movie.id].at >= resultsAt && !local.has(movie.id)
        ? withShelf(movie, membership[movie.id].saved, membership[movie.id])
        : movie,
    );
  }, [
    catalogue,
    library,
    results,
    resultsQuery,
    resultsAt,
    query,
    term,
    currentDay,
    searching,
    membership,
    acted,
  ]);
  const active = cursor.index >= 0 && cursor.index < matches.length ? cursor.index : -1;
  const onSaveButton = active >= 0 && cursor.save;
  useEffect(() => {
    if (active >= 0)
      document
        .getElementById(`${resultsId}-${matches[active].id}`)
        ?.scrollIntoView({ block: 'nearest' });
  }, [active, matches, resultsId]);
  useEffect(() => {
    function key(event: KeyboardEvent) {
      setKeyboardInput(true);
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]')
      ) {
        event.preventDefault();
        searchRef.current?.focus({ preventScroll: true });
        setDialogHandoff(false);
        setSearching(true);
      }
    }
    function pointer() {
      setKeyboardInput(false);
    }
    document.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', pointer, true);
    return () => {
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('pointerdown', pointer, true);
    };
  }, [searchRef, setSearching]);
  function closeSearch() {
    endSearch();
    setCursor(noCursor);
    setHeld(null);
  }

  function selectMovie(movie: Movie) {
    // Remove the exiting Radix layer before the native dialog takes Escape handling.
    setDialogHandoff(true);
    if (!keyboardInput) {
      searchRef.current?.blur();
      menuTrigger.current?.focus({ preventScroll: true });
    }
    closeSearch();
    onSelectMovie(movie);
  }

  function savedState(movie: Movie) {
    if (savedIds.has(movie.id)) return true;
    // A removal still being confirmed is already out of the library here.
    return pendingIds.has(movie.id) ? false : movie.saved;
  }

  /** Saves or removes in place: the panel, the query and the list all stay as they are. */
  function toggleSaved(movie: Movie) {
    if (!ready || pendingIds.has(movie.id)) return;
    const saved = savedState(movie);
    // Like the poster button, an unknown saved state is checked in details first.
    if (saved === undefined) return selectMovie(movie);
    setHeld({ term, films: matches, id: movie.id });
    if (saved) return onRemove(movie);
    onSave(movie);
    // With the query selected, typing starts the next search. Touch would show selection handles.
    const input = searchRef.current;
    if (document.activeElement === input && window.matchMedia('(pointer: fine)').matches)
      input?.select();
  }

  function changeMenu(open: boolean) {
    if (open) setDialogHandoff(false);
    setMenuOpen(open);
  }

  function openDialog(action: () => void) {
    // Native dialogs restore focus to this persistent control when they close.
    menuTrigger.current?.focus({ preventScroll: true });
    // A retained Radix layer would capture Escape ahead of the new native modal.
    setDialogHandoff(true);
    setMenuOpen(false);
    action();
  }

  return (
    <header className="app-header" data-searching={searching || undefined}>
      <div className="app-header-bar">
        <div className="app-header-inner">
          <button className="wordmark app-header-brand" onClick={onHome} aria-label="A-List home">
            <Wordmark />
          </button>
          <div ref={fieldRef} className="app-header-search-field">
            <Search size={18} aria-hidden="true" />
            <input
              ref={searchRef}
              id="film-search"
              type="search"
              role="combobox"
              aria-label="Search films"
              aria-keyshortcuts="Meta+K Control+K"
              aria-expanded={searching}
              aria-haspopup="grid"
              aria-controls={searching ? resultsId : undefined}
              aria-autocomplete="list"
              aria-activedescendant={
                searching && active >= 0
                  ? `${resultsId}-${matches[active].id}-${onSaveButton ? 'save' : 'film'}`
                  : undefined
              }
              placeholder="Search"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onFocus={() => {
                setDialogHandoff(false);
                setSearching(true);
              }}
              onClick={() => {
                setDialogHandoff(false);
                setSearching(true);
              }}
              onChange={(event) => {
                changeQuery(event.target.value);
                setCursor(noCursor);
                setSearching(true);
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  setSearching(true);
                  const step = event.key === 'ArrowDown' ? 1 : -1;
                  // Moving between films keeps the save button highlighted.
                  setCursor(({ index, save }) =>
                    !matches.length
                      ? noCursor
                      : index < 0
                        ? { index: step > 0 ? 0 : matches.length - 1, save: false }
                        : { index: (index + step + matches.length) % matches.length, save },
                  );
                } else if (
                  active >= 0 &&
                  !(event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) &&
                  // Within the text, the arrows still move the caret.
                  (onSaveButton
                    ? event.key === 'ArrowLeft'
                    : event.key === 'ArrowRight' &&
                      event.currentTarget.selectionEnd === query.length)
                ) {
                  event.preventDefault();
                  setCursor({ index: active, save: !onSaveButton });
                } else if (
                  event.key === 'Enter' &&
                  searching &&
                  matches[active >= 0 ? active : 0]
                ) {
                  event.preventDefault();
                  const movie = matches[active >= 0 ? active : 0];
                  if (!onSaveButton && !event.metaKey && !event.ctrlKey) selectMovie(movie);
                  else if (!event.repeat) toggleSaved(movie);
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  closeSearch();
                }
              }}
            />
            <div className="app-header-search-accessory">
              {query || searching ? (
                <button
                  className="app-header-search-clear"
                  aria-label={query ? 'Clear search' : 'Close search'}
                  onClick={() => {
                    if (query) {
                      changeQuery('');
                      searchRef.current?.focus();
                    } else closeSearch();
                  }}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              ) : (
                <kbd className="app-header-shortcut" aria-hidden="true">
                  {shortcut}
                </kbd>
              )}
            </div>
          </div>
          <nav className="app-header-actions" aria-label="App controls">
            <button
              className="app-header-control app-header-calendar"
              aria-label="Calendar Settings"
              disabled={!ready}
              onClick={onCalendar}
            >
              <CalendarDays size={18} aria-hidden="true" />
              <span>Calendar</span>
            </button>
            <button
              ref={menuTrigger}
              type="button"
              className="app-header-control app-header-menu-trigger"
              aria-label="Open A-List menu"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              data-state={menuOpen ? 'open' : 'closed'}
              // Once the menu's code is here, it answers these itself.
              onPointerDown={(event) => {
                if (!panels && event.button === 0 && !event.ctrlKey) changeMenu(!menuOpen);
              }}
              onKeyDown={(event) => {
                if (panels || !['Enter', ' ', 'ArrowDown'].includes(event.key)) return;
                event.preventDefault();
                changeMenu(true);
              }}
            >
              <UserRound size={18} aria-hidden="true" />
            </button>
            {panels && (
              <panels.HeaderMenu
                trigger={menuTrigger}
                open={menuOpen}
                onOpenChange={changeMenu}
                handoff={dialogHandoff}
                instant={keyboardInput}
                ready={ready}
                onAccount={() => openDialog(onAccount)}
                onAbout={() => openDialog(onAbout)}
              />
            )}
          </nav>
        </div>
      </div>
      {navigation}
      {panels && (
        <panels.SearchPanel
          field={fieldRef}
          open={searching}
          handoff={dialogHandoff}
          instant={keyboardInput}
          search={search}
          onClose={closeSearch}
          searchResults={matches}
          savedState={savedState}
          pendingIds={pendingIds}
          ready={ready}
          onSelect={selectMovie}
          onToggleSaved={toggleSaved}
          lastChanged={acted?.id}
          resultsId={resultsId}
          activeIndex={active}
          onSaveButton={onSaveButton}
          onActiveIndex={(index) => setCursor({ index, save: false })}
          saveShortcut={shortcut.replace('K', '↵')}
          currentDay={currentDay}
        />
      )}
    </header>
  );
}
