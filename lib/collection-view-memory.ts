import { sameQuery, type CollectionQuery } from './collection-query';
import { collectionFreshMs } from './refresh-rules';

type Page = { movies: unknown[]; revision?: string | null };
type Entry<T> = { value: T; day: string; at: number; extent: number };

/**
 * Lists this visit has already read, so that opening one again shows it at once. A list that names
 * its revision is kept all day and checked after it is shown; one without expires. Never persists.
 */
export class CollectionViewMemory<T extends Page> {
  private entries = new Map<string, Entry<T>>();
  private reading: { query: CollectionQuery; page: Promise<T> }[] = [];
  /** Moves when the lists are cleared, so a read that started before can tell. */
  version = 0;
  private key(query: CollectionQuery) {
    return `${query.filter}:${query.sort}`;
  }
  private usable({ value, day, at }: Entry<T>, today: string, now: number) {
    return day === today && (!!value.revision || now - at < collectionFreshMs);
  }
  has(query: CollectionQuery, day: string, now = Date.now()) {
    const entry = this.entries.get(this.key(query));
    return !!entry && this.usable(entry, day, now);
  }
  read(query: CollectionQuery, day: string, now = Date.now()) {
    const key = this.key(query),
      entry = this.entries.get(key);
    if (!entry) return null;
    this.entries.delete(key);
    if (!this.usable(entry, day, now)) return null;
    this.entries.set(key, entry);
    return entry;
  }
  remember(query: CollectionQuery, value: T, day: string, extent: number, now = Date.now()) {
    const key = this.key(query);
    this.entries.delete(key);
    if (value.movies.length > 250) return;
    this.entries.set(key, { value, day, at: now, extent });
    if (this.entries.size > 6) this.entries.delete(this.entries.keys().next().value!);
  }
  /** A list being read ahead of time. Opening it meanwhile waits for the same answer. */
  share(query: CollectionQuery, page: Promise<T>) {
    const entry = { query, page };
    this.reading.push(entry);
    const done = () => {
      this.reading = this.reading.filter((item) => item !== entry);
    };
    void page.then(done, done);
    return page;
  }
  shared(query: CollectionQuery) {
    return this.reading.find((item) => sameQuery(item.query, query))?.page;
  }
  /** Keep the lists to show, but have each one read again when it is opened. */
  expire() {
    for (const [key, entry] of this.entries) this.entries.set(key, { ...entry, at: 0 });
  }
  clear() {
    this.version++;
    this.entries.clear();
    this.reading = [];
  }
}
