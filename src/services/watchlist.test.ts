/**
 * Watchlist service — saving a "to watch" list and moving a film from it to the
 * watched list in one step (markAsWatched).
 *
 * Contract under test (src/services/watchlist.ts, not written yet — these tests
 * are the red phase):
 *   loadWatchlist(storage)                 → WatchlistItem[] ([] when nothing usable is saved)
 *   addToWatchlist(imdbId, {storage,today}) → { ok, item } | { ok:false, reason: 'duplicate' | 'already_watched' | 'storage' }
 *   removeFromWatchlist(id, {storage})      → { ok } | { ok:false, reason:'storage' }   (already gone = removed)
 *   markAsWatched(id, {storage,today})      → { ok, entry, alreadyWatched? } | { ok:false, reason:'missing' | 'storage' }
 *
 * The watchlist lives under its own key; the watched list keeps using
 * `filmlog:movies`. localStorage is replaced with an in-memory fake.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { withDefaults } from '../lib/movies'
import type { MovieEntry, WatchlistItem } from '../types/movie'
import { STORAGE_KEY, loadEntries } from './storage'
import { WATCHLIST_KEY, addToWatchlist, loadWatchlist, markAsWatched, removeFromWatchlist } from './watchlist'

const TODAY = new Date(2025, 5, 15) // 2025-06-15

interface FakeStorage extends Storage {
  /** Make every write to `key` throw, like a full disk would. */
  failWritesTo(key: string): void
}

function memoryStorage(seed: { movies?: MovieEntry[]; watchlist?: WatchlistItem[] } = {}): FakeStorage {
  const data = new Map<string, string>()
  if (seed.movies) data.set(STORAGE_KEY, JSON.stringify({ version: 1, entries: seed.movies }))
  if (seed.watchlist) data.set(WATCHLIST_KEY, JSON.stringify({ version: 1, items: seed.watchlist }))
  const failing = new Set<string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => {
      if (failing.has(k)) throw new DOMException('Quota exceeded', 'QuotaExceededError')
      data.set(k, String(v))
    },
    failWritesTo: (k) => void failing.add(k),
  }
}

const item = (over: Partial<WatchlistItem> & Pick<WatchlistItem, 'id' | 'imdb_id'>): WatchlistItem => ({
  imdb_link: `https://www.imdb.com/title/${over.imdb_id}/`,
  added_date: '2025-06-01',
  ...over,
})

const heatWish = item({ id: 1, imdb_id: 'tt0113277', name: 'Heat (Director’s Cut)' })
const tdkWish = item({ id: 2, imdb_id: 'tt0468569' })
const alienWish = item({ id: 3, imdb_id: 'tt0078748' })
const seen = withDefaults({ id: 1, imdb_id: 'tt0111161', personal_rating: 9.5, comments: 'Classic.', watch_date: '2020-01-01' })

const watched = (s: Storage) => loadEntries(s) ?? []
const wishes = (s: Storage) => loadWatchlist(s)
const ids = (list: { imdb_id: string }[]) => list.map((x) => x.imdb_id)

/** The rule the whole feature exists for: no film is on both lists, and none twice on one. */
function expectNoDuplicates(s: Storage) {
  const all = [...ids(watched(s)), ...ids(wishes(s))]
  expect(new Set(all).size).toBe(all.length)
}

afterEach(() => vi.restoreAllMocks())

describe('loadWatchlist', () => {
  it('WL-1 returns an empty list for a first-time visitor', () => {
    expect(loadWatchlist(memoryStorage())).toEqual([])
  })

  it('WL-2 returns an empty list (and warns) when the saved data is corrupt', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const storage = memoryStorage()
    storage.setItem(WATCHLIST_KEY, '{not json')
    expect(loadWatchlist(storage)).toEqual([])
    expect(warn).toHaveBeenCalled()
  })

  it('WL-3 returns an empty list when the storage is blocked (null)', () => {
    expect(loadWatchlist(null)).toEqual([])
  })

  it('WL-4 reads the watchlist without touching the watched list', () => {
    const storage = memoryStorage({ movies: [seen], watchlist: [heatWish] })
    expect(loadWatchlist(storage)).toEqual([heatWish])
    expect(watched(storage)).toEqual([seen])
  })
})

describe('addToWatchlist', () => {
  it('WL-5 saves the film with the next free id, today’s date and the default IMDb link', async () => {
    const storage = memoryStorage({ watchlist: [heatWish, tdkWish] })
    const result = await addToWatchlist('tt0078748', { storage, today: TODAY })
    expect(result).toMatchObject({
      ok: true,
      item: { id: 3, imdb_id: 'tt0078748', imdb_link: 'https://www.imdb.com/title/tt0078748/', added_date: '2025-06-15' },
    })
    expect(ids(wishes(storage))).toEqual(['tt0113277', 'tt0468569', 'tt0078748'])
  })

  it('WL-6 never reuses a gap left by a removed film (same rule as the watched list: largest id + 1)', async () => {
    const storage = memoryStorage({ watchlist: [heatWish, tdkWish] })
    await removeFromWatchlist(1, { storage })
    const result = await addToWatchlist('tt0078748', { storage, today: TODAY })
    expect(result).toMatchObject({ ok: true, item: { id: 3 } })
    expect(wishes(storage).map((w) => w.id)).toEqual([2, 3])
  })

  it('WL-7 rejects a film already on the watchlist and leaves the list unchanged', async () => {
    const storage = memoryStorage({ watchlist: [heatWish] })
    const result = await addToWatchlist('tt0113277', { storage, today: TODAY })
    expect(result).toEqual({ ok: false, reason: 'duplicate' })
    expect(wishes(storage)).toEqual([heatWish])
  })

  it('WL-8 rejects a film that is already in the watched list', async () => {
    const storage = memoryStorage({ movies: [seen] })
    const result = await addToWatchlist(seen.imdb_id, { storage, today: TODAY })
    expect(result).toEqual({ ok: false, reason: 'already_watched' })
    expect(wishes(storage)).toEqual([])
  })

  it('WL-9 reports a storage failure and saves nothing', async () => {
    const storage = memoryStorage()
    storage.failWritesTo(WATCHLIST_KEY)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await addToWatchlist('tt0113277', { storage, today: TODAY })).toEqual({ ok: false, reason: 'storage' })
    expect(wishes(storage)).toEqual([])
  })
})

describe('removeFromWatchlist', () => {
  it('WL-10 removes only the chosen film', async () => {
    const storage = memoryStorage({ watchlist: [heatWish, tdkWish, alienWish] })
    expect(await removeFromWatchlist(2, { storage })).toEqual({ ok: true })
    expect(wishes(storage)).toEqual([heatWish, alienWish])
  })

  it('WL-11 counts a film that is already gone as removed', async () => {
    const storage = memoryStorage({ watchlist: [heatWish] })
    expect(await removeFromWatchlist(99, { storage })).toEqual({ ok: true })
    expect(wishes(storage)).toEqual([heatWish])
  })

  it('WL-12 reports a storage failure and keeps the film', async () => {
    const storage = memoryStorage({ watchlist: [heatWish] })
    storage.failWritesTo(WATCHLIST_KEY)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await removeFromWatchlist(1, { storage })).toEqual({ ok: false, reason: 'storage' })
    expect(wishes(storage)).toEqual([heatWish])
  })
})

describe('markAsWatched — the transition', () => {
  it('TR-1 moves the film: it leaves the watchlist and appears in the watched list', async () => {
    const storage = memoryStorage({ movies: [seen], watchlist: [heatWish, tdkWish] })
    const result = await markAsWatched(1, { storage, today: TODAY })
    expect(result.ok).toBe(true)
    expect(ids(watched(storage))).toEqual(['tt0111161', 'tt0113277'])
    expect(ids(wishes(storage))).toEqual(['tt0468569'])
  })

  it('TR-2 gives the watched entry the next free id of the watched list, not the watchlist id', async () => {
    const storage = memoryStorage({ movies: [seen, withDefaults({ id: 7, imdb_id: 'tt0000007' })], watchlist: [heatWish] })
    const result = await markAsWatched(1, { storage, today: TODAY })
    expect(result).toMatchObject({ ok: true, entry: { id: 8 } })
  })

  it('TR-3 carries over the film’s identity: IMDb id, link and a custom name', async () => {
    const storage = memoryStorage({ watchlist: [heatWish] })
    const result = await markAsWatched(1, { storage, today: TODAY })
    expect(result).toMatchObject({
      ok: true,
      entry: { imdb_id: 'tt0113277', imdb_link: heatWish.imdb_link, name: 'Heat (Director’s Cut)' },
    })
  })

  it('TR-4 fills the personal fields with "just watched" defaults (watch date = today)', async () => {
    const storage = memoryStorage({ watchlist: [tdkWish] })
    const result = await markAsWatched(2, { storage, today: TODAY })
    expect(result).toMatchObject({
      ok: true,
      entry: {
        watch_date: '2025-06-15',
        personal_rating: 0,
        rewatch_count: 0,
        comments: '',
        mood_labels: [],
        watched_with: [],
        watch_location: 0,
      },
    })
  })

  it('TR-5 does not leak watchlist-only fields into the watched entry', async () => {
    const storage = memoryStorage({ watchlist: [heatWish] })
    const result = await markAsWatched(1, { storage, today: TODAY })
    expect(result).toMatchObject({ ok: true })
    if (result.ok) expect(result.entry).not.toHaveProperty('added_date')
    expect(watched(storage)[0]).not.toHaveProperty('added_date')
  })

  it('TR-6 saves exactly what it returns', async () => {
    const storage = memoryStorage({ watchlist: [heatWish] })
    const result = await markAsWatched(1, { storage, today: TODAY })
    if (!result.ok) throw new Error('expected success')
    expect(watched(storage)).toEqual([result.entry])
  })

  it('TR-7 leaves every other film on both lists untouched and in order', async () => {
    const storage = memoryStorage({ movies: [seen], watchlist: [heatWish, tdkWish, alienWish] })
    await markAsWatched(2, { storage, today: TODAY })
    expect(watched(storage)[0]).toEqual(seen)
    expect(wishes(storage)).toEqual([heatWish, alienWish])
  })

  it('TR-8 conserves the total: watched +1, watchlist −1', async () => {
    const storage = memoryStorage({ movies: [seen], watchlist: [heatWish, tdkWish, alienWish] })
    const before = watched(storage).length + wishes(storage).length
    await markAsWatched(1, { storage, today: TODAY })
    expect(watched(storage)).toHaveLength(2)
    expect(wishes(storage)).toHaveLength(2)
    expect(watched(storage).length + wishes(storage).length).toBe(before)
  })

  it('TR-9 reads both lists fresh, so a film added from another tab is kept and its id is not reused', async () => {
    const storage = memoryStorage({ movies: [seen], watchlist: [heatWish] })
    // "another tab" saves a watched film after this one was loaded
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, entries: [seen, withDefaults({ id: 2, imdb_id: 'tt0000002' })] }))
    const result = await markAsWatched(1, { storage, today: TODAY })
    expect(result).toMatchObject({ ok: true, entry: { id: 3 } })
    expect(ids(watched(storage))).toEqual(['tt0111161', 'tt0000002', 'tt0113277'])
  })
})

describe('markAsWatched — no duplicates across lists', () => {
  it('TR-10 an id that is not on the watchlist is "missing" and nothing is written', async () => {
    const storage = memoryStorage({ movies: [seen], watchlist: [heatWish] })
    const setItem = vi.spyOn(storage, 'setItem')
    expect(await markAsWatched(99, { storage, today: TODAY })).toEqual({ ok: false, reason: 'missing' })
    expect(setItem).not.toHaveBeenCalled()
    expect(watched(storage)).toEqual([seen])
    expect(wishes(storage)).toEqual([heatWish])
  })

  it('TR-11 a second click on the same film cannot create a second watched entry', async () => {
    const storage = memoryStorage({ watchlist: [heatWish] })
    expect(await markAsWatched(1, { storage, today: TODAY })).toMatchObject({ ok: true })
    expect(await markAsWatched(1, { storage, today: TODAY })).toEqual({ ok: false, reason: 'missing' })
    expect(watched(storage)).toHaveLength(1)
    expectNoDuplicates(storage)
  })

  it('TR-12 two concurrent clicks on the same film still give one watched entry', async () => {
    const storage = memoryStorage({ watchlist: [heatWish] })
    const [a, b] = await Promise.all([
      markAsWatched(1, { storage, today: TODAY }),
      markAsWatched(1, { storage, today: TODAY }),
    ])
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1)
    expect(watched(storage)).toHaveLength(1)
    expectNoDuplicates(storage)
  })

  it('TR-13 a stale watchlist item for a film already watched is cleared without a second entry or losing the visitor’s data', async () => {
    const rated = withDefaults({ id: 4, imdb_id: 'tt0113277', personal_rating: 8, comments: 'Great shootout.', watch_date: '2024-03-01' })
    const storage = memoryStorage({ movies: [rated], watchlist: [heatWish, tdkWish] })
    const result = await markAsWatched(1, { storage, today: TODAY })
    expect(result).toMatchObject({ ok: true, alreadyWatched: true, entry: rated })
    expect(watched(storage)).toEqual([rated]) // untouched: no new entry, rating and comment kept
    expect(ids(wishes(storage))).toEqual(['tt0468569'])
    expectNoDuplicates(storage)
  })

  it('TR-14 moving every film one by one, in any order, never duplicates and ends with an empty watchlist', async () => {
    const storage = memoryStorage({ movies: [seen], watchlist: [heatWish, tdkWish, alienWish] })
    for (const id of [3, 1, 2]) {
      expect(await markAsWatched(id, { storage, today: TODAY })).toMatchObject({ ok: true })
      expectNoDuplicates(storage)
    }
    expect(wishes(storage)).toEqual([])
    expect(ids(watched(storage)).sort()).toEqual(['tt0078748', 'tt0111161', 'tt0113277', 'tt0468569'])
    expect(watched(storage).map((e) => e.id)).toEqual([1, 2, 3, 4]) // fresh ids, no gaps, no repeats
  })
})

describe('markAsWatched — storage failures keep the lists consistent', () => {
  it('TR-15 if the watched list cannot be saved, nothing changes', async () => {
    const storage = memoryStorage({ movies: [seen], watchlist: [heatWish] })
    storage.failWritesTo(STORAGE_KEY)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await markAsWatched(1, { storage, today: TODAY })).toEqual({ ok: false, reason: 'storage' })
    expect(watched(storage)).toEqual([seen])
    expect(wishes(storage)).toEqual([heatWish])
  })

  it('TR-16 if the watchlist cannot be saved, the watched list is rolled back (the film is never on both)', async () => {
    const storage = memoryStorage({ movies: [seen], watchlist: [heatWish] })
    storage.failWritesTo(WATCHLIST_KEY)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await markAsWatched(1, { storage, today: TODAY })).toEqual({ ok: false, reason: 'storage' })
    expect(watched(storage)).toEqual([seen])
    expect(wishes(storage)).toEqual([heatWish])
    expectNoDuplicates(storage)
  })

  it('TR-17 blocked storage (null) reports a storage failure instead of throwing', async () => {
    await expect(markAsWatched(1, { storage: null, today: TODAY })).resolves.toMatchObject({ ok: false })
  })
})
