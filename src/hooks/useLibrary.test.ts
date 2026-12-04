/**
 * useLibrary — owns BOTH lists (watched + watchlist) so a transition updates
 * them together and the badge counts can never drift from what is on screen.
 *
 * Contract under test (src/hooks/useLibrary.ts, not written yet):
 *   useLibrary({ loadMovies, loadWatchlist, markAsWatched })
 *     → { status, error, movies, watchlist, counts: { watched, watchlist }, markAsWatched(id) }
 *   Every dependency is injectable. Counts are derived from the lists, never stored.
 *   On success the film leaves `watchlist` and joins `movies`, reusing the OMDb
 *   details it already has (no second lookup).
 */
import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { MarkWatchedResult } from '../services/watchlist'
import { makeMovie, makeWatchlistMovie } from '../test/factories'
import type { Movie, MovieEntry, WatchlistMovie } from '../types/movie'
import { useLibrary } from './useLibrary'

const entryFor = (w: WatchlistMovie, id: number): MovieEntry => ({
  id,
  imdb_id: w.imdb_id,
  imdb_link: w.imdb_link,
  name: w.name,
  personal_rating: 0,
  mood_labels: [],
  comments: '',
  rewatch_count: 0,
  watch_date: '2025-06-15',
  watched_with: [],
  watch_location: 0,
})

/** A stand-in for the service: succeeds with a fresh watched entry. */
function fakeMark(watchlist: WatchlistMovie[], firstFreeId: number) {
  let id = firstFreeId
  return vi.fn(async (wishId: number): Promise<MarkWatchedResult> => {
    const wish = watchlist.find((w) => w.id === wishId)
    return wish ? { ok: true, entry: entryFor(wish, id++) } : { ok: false, reason: 'missing' }
  })
}

function setup(opts: { movies?: Movie[]; watchlist?: WatchlistMovie[]; mark?: ReturnType<typeof fakeMark> } = {}) {
  const movies = opts.movies ?? [makeMovie({ id: 1, imdb_id: 'tt0111161' })]
  const watchlist = opts.watchlist ?? [
    makeWatchlistMovie({ id: 1, imdb_id: 'tt0113277', poster: 'p-heat.jpg', genre: 'Crime' }),
    makeWatchlistMovie({ id: 2, imdb_id: 'tt0468569' }),
    makeWatchlistMovie({ id: 3, imdb_id: 'tt0078748' }),
  ]
  const mark = opts.mark ?? fakeMark(watchlist, 2)
  const hook = renderHook(() =>
    useLibrary({
      loadMovies: () => Promise.resolve(movies),
      loadWatchlist: () => Promise.resolve(watchlist),
      markAsWatched: mark,
    }),
  )
  return { ...hook, mark, watchlist, movies }
}

const imdbIds = (r: { current: ReturnType<typeof useLibrary> }) => [
  ...r.current.movies.map((m) => m.imdb_id),
  ...r.current.watchlist.map((w) => w.imdb_id),
]

describe('useLibrary — loading and counts', () => {
  it('LIB-1 starts loading with empty lists and zero counts, then exposes both lists', async () => {
    const { result } = setup()
    expect(result.current.status).toBe('loading')
    expect(result.current.counts).toEqual({ watched: 0, watchlist: 0 })

    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.movies).toHaveLength(1)
    expect(result.current.watchlist).toHaveLength(3)
    expect(result.current.counts).toEqual({ watched: 1, watchlist: 3 })
  })

  it('LIB-2 reports a failure to load either list', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result } = renderHook(() =>
      useLibrary({
        loadMovies: () => Promise.resolve([]),
        loadWatchlist: () => Promise.reject(new Error('boom')),
        markAsWatched: vi.fn(),
      }),
    )
    await waitFor(() => expect(result.current.status).toBe('error'))
    expect(result.current.error).toBe('boom')
  })

  it('LIB-3 loads only once even if new loaders are passed on re-render', async () => {
    const loadMovies = vi.fn(() => Promise.resolve([] as Movie[]))
    const loadWatchlist = vi.fn(() => Promise.resolve([] as WatchlistMovie[]))
    const { result, rerender } = renderHook(() =>
      useLibrary({ loadMovies: () => loadMovies(), loadWatchlist: () => loadWatchlist(), markAsWatched: vi.fn() }),
    )
    await waitFor(() => expect(result.current.status).toBe('ready'))
    rerender()
    rerender()
    expect(loadMovies).toHaveBeenCalledTimes(1)
    expect(loadWatchlist).toHaveBeenCalledTimes(1)
  })
})

describe('useLibrary — markAsWatched', () => {
  it('LIB-4 moves the film: off the watchlist, onto the watched list', async () => {
    const { result } = setup()
    await waitFor(() => expect(result.current.status).toBe('ready'))

    await act(async () => {
      expect(await result.current.markAsWatched(1)).toMatchObject({ ok: true })
    })

    expect(result.current.watchlist.map((w) => w.imdb_id)).toEqual(['tt0468569', 'tt0078748'])
    expect(result.current.movies.map((m) => m.imdb_id)).toEqual(['tt0111161', 'tt0113277'])
  })

  it('LIB-5 the watched film keeps its OMDb details (poster, genre) and gets the entry’s personal fields', async () => {
    const { result } = setup()
    await waitFor(() => expect(result.current.status).toBe('ready'))
    await act(async () => void (await result.current.markAsWatched(1)))

    expect(result.current.movies.at(-1)).toMatchObject({
      id: 2, // the watched list’s own id, not the watchlist id
      imdb_id: 'tt0113277',
      poster: 'p-heat.jpg',
      genre: 'Crime',
      watch_date: '2025-06-15',
      personal_rating: 0,
    })
    expect(result.current.movies.at(-1)).not.toHaveProperty('added_date')
  })

  it('LIB-6 badge counts follow the move: watched +1, watchlist −1, total unchanged', async () => {
    const { result } = setup()
    await waitFor(() => expect(result.current.status).toBe('ready'))
    const total = result.current.counts.watched + result.current.counts.watchlist

    await act(async () => void (await result.current.markAsWatched(2)))

    expect(result.current.counts).toEqual({ watched: 2, watchlist: 2 })
    expect(result.current.counts.watched + result.current.counts.watchlist).toBe(total)
  })

  it('LIB-7 counts always equal the list lengths, through a whole sequence of moves', async () => {
    const { result } = setup()
    await waitFor(() => expect(result.current.status).toBe('ready'))

    for (const id of [3, 1, 2]) {
      await act(async () => void (await result.current.markAsWatched(id)))
      expect(result.current.counts).toEqual({
        watched: result.current.movies.length,
        watchlist: result.current.watchlist.length,
      })
    }
    expect(result.current.counts).toEqual({ watched: 4, watchlist: 0 })
  })

  it('LIB-8 no film is ever on both lists, or twice on one', async () => {
    const { result } = setup()
    await waitFor(() => expect(result.current.status).toBe('ready'))
    for (const id of [2, 3, 1]) {
      await act(async () => void (await result.current.markAsWatched(id)))
      const all = imdbIds(result)
      expect(new Set(all).size).toBe(all.length)
    }
  })

  it('LIB-9 a failed transition changes nothing: lists and counts stay as they were', async () => {
    const mark = vi.fn(async (): Promise<MarkWatchedResult> => ({ ok: false, reason: 'storage' }))
    const { result } = setup({ mark })
    await waitFor(() => expect(result.current.status).toBe('ready'))
    const before = { movies: result.current.movies, watchlist: result.current.watchlist, counts: result.current.counts }

    await act(async () => {
      expect(await result.current.markAsWatched(1)).toEqual({ ok: false, reason: 'storage' })
    })

    expect(result.current.movies).toEqual(before.movies)
    expect(result.current.watchlist).toEqual(before.watchlist)
    expect(result.current.counts).toEqual(before.counts)
  })

  it('LIB-10 a "missing" film (already moved in another tab) changes nothing', async () => {
    const { result } = setup()
    await waitFor(() => expect(result.current.status).toBe('ready'))
    await act(async () => {
      expect(await result.current.markAsWatched(99)).toEqual({ ok: false, reason: 'missing' })
    })
    expect(result.current.counts).toEqual({ watched: 1, watchlist: 3 })
  })

  it('LIB-11 if the service says the film was already watched, it leaves the watchlist but is not added a second time', async () => {
    const watchlist = [makeWatchlistMovie({ id: 1, imdb_id: 'tt0113277' }), makeWatchlistMovie({ id: 2, imdb_id: 'tt0468569' })]
    const already = makeMovie({ id: 4, imdb_id: 'tt0113277', personal_rating: 8, comments: 'Great shootout.' })
    const mark = vi.fn(async (): Promise<MarkWatchedResult> => ({ ok: true, alreadyWatched: true, entry: already }))
    const { result } = setup({ movies: [already], watchlist, mark })
    await waitFor(() => expect(result.current.status).toBe('ready'))

    await act(async () => void (await result.current.markAsWatched(1)))

    expect(result.current.movies).toEqual([already]) // one entry, visitor’s rating and comment intact
    expect(result.current.watchlist.map((w) => w.imdb_id)).toEqual(['tt0468569'])
    expect(result.current.counts).toEqual({ watched: 1, watchlist: 1 })
  })

  it('LIB-12 a double click while the first is still saving reaches the service once and counts once', async () => {
    let finish!: (r: MarkWatchedResult) => void
    const mark = vi.fn(() => new Promise<MarkWatchedResult>((resolve) => (finish = resolve)))
    const { result, watchlist } = setup({ mark })
    await waitFor(() => expect(result.current.status).toBe('ready'))

    let first!: Promise<MarkWatchedResult>
    let second!: Promise<MarkWatchedResult>
    await act(async () => {
      first = result.current.markAsWatched(1)
      second = result.current.markAsWatched(1)
    })
    expect(mark).toHaveBeenCalledTimes(1)

    await act(async () => {
      finish({ ok: true, entry: entryFor(watchlist[0], 2) })
      await Promise.all([first, second])
    })
    expect(result.current.counts).toEqual({ watched: 2, watchlist: 2 })
    expect(result.current.movies.filter((m) => m.imdb_id === 'tt0113277')).toHaveLength(1)
  })

  it('LIB-13 after a failed try the film can be moved again (the in-flight guard is released)', async () => {
    const mark = vi
      .fn<(id: number) => Promise<MarkWatchedResult>>()
      .mockResolvedValueOnce({ ok: false, reason: 'storage' })
      .mockImplementationOnce(async () => ({ ok: true, entry: entryFor(makeWatchlistMovie({ id: 1, imdb_id: 'tt0113277' }), 2) }))
    const { result } = setup({ mark })
    await waitFor(() => expect(result.current.status).toBe('ready'))

    await act(async () => void (await result.current.markAsWatched(1)))
    expect(result.current.counts).toEqual({ watched: 1, watchlist: 3 })
    await act(async () => void (await result.current.markAsWatched(1)))
    expect(result.current.counts).toEqual({ watched: 2, watchlist: 2 })
  })

  it('LIB-14 different films can be moved at the same time without losing either update', async () => {
    const { result } = setup()
    await waitFor(() => expect(result.current.status).toBe('ready'))
    await act(async () => {
      await Promise.all([result.current.markAsWatched(1), result.current.markAsWatched(2)])
    })
    expect(result.current.counts).toEqual({ watched: 3, watchlist: 1 })
    expect(result.current.watchlist.map((w) => w.imdb_id)).toEqual(['tt0078748'])
  })
})
