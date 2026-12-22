import { titleKey } from './film-identity';

/**
 * Forgiving title search: accents, punctuation and word breaks are ignored, so
 * "spiderman" and "spider man" both find "Spider-Man". For finding films only;
 * it never decides film identity.
 */
export function titleMatcher(query: string): (title: string) => boolean {
  const literal = query.trim().toLowerCase();
  const key = titleKey(query);
  const joined = key.replaceAll(' ', '');
  return (title) => {
    if (title.toLowerCase().includes(literal)) return true;
    if (!key) return false;
    const candidate = titleKey(title);
    if (candidate.includes(key)) return true;
    // Joined words only match from the start of a word, and never for very short queries.
    if (joined.length < 4) return false;
    const words = candidate.split(' ');
    return words.some((_, index) => words.slice(index).join('').startsWith(joined));
  };
}
