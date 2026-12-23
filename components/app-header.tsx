'use client';
import { releaseDay } from '../lib/release-day';

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { DropdownMenu, Popover } from 'radix-ui';
import {
  CalendarDays,
  CircleHelp,
  LoaderCircle,
  LogOut,
  Search,
  X,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import './app-header.css';
import { Wordmark } from './wordmark';
import { useFilmSearch } from '../hooks/use-film-search';
import { withShelf, type ShelfDates } from '../lib/library-shelf';
import { keepShown, searchMatches } from '../lib/search-results';
import type { Movie } from '../lib/model';
import { MovieSearch } from './movie-search';
import { useExitPresence } from '../hooks/use-exit-presence';
import { ExitContent } from './feedback-surface';

const noFilms: Movie[] = [];
const noIds = new Set<string>();
/** The highlighted result, and whether its save button is highlighted instead of the film. */
const noCursor = { index: -1, save: false };
type HeaderMembership = Record<string, { saved: boolean; at: number } & Partial<ShelfDates>>;
const emptyMembership: HeaderMembership = {};

const noSubscription = () => () => {};
const searchShortcut = () => (/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K');

type AppHeaderProps = {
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
  const [signingOut, setSigningOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialogHandoff, setDialogHandoff] = useState(false);
  const [keyboardInput, setKeyboardInput] = useState(true);
  const menuTrigger = useRef<HTMLButtonElement>(null);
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
  const { ref: menuRef, mounted: menuMounted } = useExitPresence<HTMLDivElement>(menuOpen);
  const { ref: searchPanelRef, mounted: searchMounted } =
    useExitPresence<HTMLDivElement>(searching);
  const resultsId = useId();
  useEffect(() => {
    if (!searching) return;
    const viewport = window.visualViewport;
    if (!viewport) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // The portal adds the panel after this effect, so look it up on each update.
        const panel = searchPanelRef.current;
        if (panel) {
          const room =
            viewport.offsetTop + viewport.height - panel.getBoundingClientRect().top - 12;
          panel.style.setProperty('--search-visible-height', `${Math.max(80, room)}px`);
        }
        // Messages about a save stay above the on-screen keyboard.
        const covered =
          document.documentElement.clientHeight - viewport.offsetTop - viewport.height;
        document.documentElement.style.setProperty(
          '--keyboard-inset',
          `${viewport.scale > 1 ? 0 : Math.max(0, covered)}px`,
        );
      });
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame);
      document.documentElement.style.removeProperty('--keyboard-inset');
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [searching, searchPanelRef]);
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

  function openDialog(action: () => void) {
    // Native dialogs restore focus to this persistent control when they close.
    menuTrigger.current?.focus({ preventScroll: true });
    // A retained Radix layer would capture Escape ahead of the new native modal.
    setDialogHandoff(true);
    setMenuOpen(false);
    action();
  }

  return (
    <header className="app-header">
      <Popover.Root
        open={searching}
        onOpenChange={(open) => {
          if (!open) {
            closeSearch();
          }
        }}
      >
        <Popover.Anchor asChild>
          <div className="app-header-inner">
            <button className="wordmark app-header-brand" onClick={onHome} aria-label="A-List home">
              <Wordmark />
            </button>
            <div className="app-header-search-field">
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
              <DropdownMenu.Root
                modal={false}
                open={menuOpen}
                onOpenChange={(open) => {
                  if (open) setDialogHandoff(false);
                  setMenuOpen(open);
                }}
              >
                <DropdownMenu.Trigger
                  ref={menuTrigger}
                  className="app-header-control app-header-menu-trigger"
                  aria-label="Open A-List menu"
                >
                  <UserRound size={18} aria-hidden="true" />
                </DropdownMenu.Trigger>
                {menuMounted && !dialogHandoff && (
                  <DropdownMenu.Portal forceMount>
                    <DropdownMenu.Content
                      forceMount
                      ref={menuRef}
                      data-instant={keyboardInput}
                      inert={!menuOpen}
                      className="app-header-menu"
                      align="end"
                      sideOffset={8}
                      collisionPadding={12}
                      aria-label="A-List menu"
                      onInteractOutside={(event) => {
                        // The trigger owns toggling. A retained closing layer must not
                        // dismiss the same pointer event again after it reopens the menu.
                        if (!menuOpen || menuTrigger.current?.contains(event.target as Node))
                          event.preventDefault();
                      }}
                      onCloseAutoFocus={(event) => {
                        const focused = document.activeElement;
                        if (
                          document.querySelector('dialog[open]') ||
                          (focused instanceof HTMLElement &&
                            focused !== document.body &&
                            focused !== menuTrigger.current &&
                            !focused.closest('[data-radix-menu-content]'))
                        )
                          event.preventDefault();
                      }}
                    >
                      <DropdownMenu.Label className="app-header-menu-label">
                        Settings & Help
                      </DropdownMenu.Label>
                      <DropdownMenu.Item
                        className="app-header-menu-item"
                        disabled={!ready}
                        onSelect={() => openDialog(onAccount)}
                      >
                        <UserRound size={17} aria-hidden="true" />
                        Account Settings
                      </DropdownMenu.Item>
                      <DropdownMenu.Item
                        className="app-header-menu-item"
                        onSelect={() => openDialog(onAbout)}
                      >
                        <CircleHelp size={17} aria-hidden="true" />
                        How A-List Works
                      </DropdownMenu.Item>
                      <DropdownMenu.Item className="app-header-menu-item" asChild>
                        <Link href="/privacy">
                          <ShieldCheck size={17} aria-hidden="true" />
                          Privacy & Your Data
                        </Link>
                      </DropdownMenu.Item>
                      <DropdownMenu.Separator className="app-header-menu-rule" />
                      <form
                        action="/auth/signout"
                        method="post"
                        onSubmit={() => setSigningOut(true)}
                      >
                        <DropdownMenu.Item
                          asChild
                          disabled={signingOut}
                          onSelect={(event) => event.preventDefault()}
                        >
                          <button
                            type="submit"
                            className="app-header-control app-header-signout"
                            disabled={signingOut}
                            aria-busy={signingOut}
                            data-state={signingOut ? 'loading' : undefined}
                          >
                            {signingOut ? (
                              <LoaderCircle size={17} className="spin" aria-hidden="true" />
                            ) : (
                              <LogOut size={17} aria-hidden="true" />
                            )}
                            {signingOut ? 'Signing out…' : 'Sign Out'}
                          </button>
                        </DropdownMenu.Item>
                      </form>
                    </DropdownMenu.Content>
                  </DropdownMenu.Portal>
                )}
              </DropdownMenu.Root>
            </nav>
          </div>
        </Popover.Anchor>
        {searchMounted && (searching || !dialogHandoff) && (
          <Popover.Portal forceMount>
            <Popover.Content
              forceMount
              ref={searchPanelRef}
              data-instant={keyboardInput}
              inert={!searching}
              className="app-search-panel"
              aria-label="Film search"
              sideOffset={10}
              collisionPadding={16}
              align="center"
              onOpenAutoFocus={(event) => event.preventDefault()}
              onCloseAutoFocus={(event) => event.preventDefault()}
              onInteractOutside={(event) => {
                const target = event.target as Element;
                // Undo and other messages about a save leave the results open.
                if (
                  searchRef.current?.parentElement?.contains(target) ||
                  target.closest?.('.toast')
                )
                  event.preventDefault();
              }}
              onEscapeKeyDown={() => {
                closeSearch();
              }}
            >
              <ExitContent open={searching}>
                <MovieSearch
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
              </ExitContent>
            </Popover.Content>
          </Popover.Portal>
        )}
      </Popover.Root>
    </header>
  );
}
