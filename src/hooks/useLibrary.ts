import { useCallback, useEffect, useRef, useState } from 'react'
import { loadMovies } from '../services/movies'
import { loadWatchlistMovies, markAsWatched, type MarkWatchedResult } from '../services/watchlist'
import type { LoadStatus, Movie, WatchlistMovie } from '../types/movie'

export interface LibraryDeps {
  loadMovies: () => Promise<Movie[]>
  loadWatchlist: () => Promise<WatchlistMovie[]>
  markAsWatched: (id: number) => Promise<MarkWatchedResult>
}

const defaults: LibraryDeps = {
  loadMovies: () => loadMovies(),
  loadWatchlist: () => loadWatchlistMovies(),
  markAsWatched: (id) => markAsWatched(id),
}

/** Both lists live in one state object, so a move updates them together. */
interface Lists {
  movies: Movie[]
  watchlist: WatchlistMovie[]
}

/** The watched and to-watch lists. Dependencies are read once, on mount. */
export function useLibrary(overrides: Partial<LibraryDeps> = {}) {
  const [deps] = useState<LibraryDeps>(() => ({ ...defaults, ...overrides }))
  const [lists, setLists] = useState<Lists>({ movies: [], watchlist: [] })
  const [status, setStatus] = useState<LoadStatus>('loading')
  const [error, setError] = useState<string>()
  const inFlight = useRef(new Map<number, Promise<MarkWatchedResult>>())

  useEffect(() => {
    let cancelled = false
    Promise.all([deps.loadMovies(), deps.loadWatchlist()])
      .then(([movies, watchlist]) => {
        if (cancelled) return
        setLists({ movies, watchlist })
        setStatus('ready')
      })
      .catch((err: Error) => {
        console.error('Failed to initialize:', err)
        if (cancelled) return
        setError(err.message)
        setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [deps])

  const move = useCallback(
    async (id: number) => {
      const result = await deps.markAsWatched(id)
      if (!result.ok) return result
      setLists((current) => {
        const wish = current.watchlist.find((w) => w.id === id)
        if (!wish) return current
        const watchlist = current.watchlist.filter((w) => w.id !== id)
        if (current.movies.some((m) => m.imdb_id === result.entry.imdb_id)) return { ...current, watchlist }
        const { added_date: _addedDate, ...film } = wish
        void _addedDate
        return { movies: [...current.movies, { ...film, ...result.entry }], watchlist }
      })
      return result
    },
    [deps],
  )

  /** A repeat call for a film still being saved shares the first call's result. */
  const markWatched = useCallback(
    (id: number): Promise<MarkWatchedResult> => {
      const running = inFlight.current.get(id)
      if (running) return running
      const next = move(id).finally(() => inFlight.current.delete(id))
      inFlight.current.set(id, next)
      return next
    },
    [move],
  )

  const { movies, watchlist } = lists
  const counts = { watched: movies.length, watchlist: watchlist.length }
  return { status, error, movies, watchlist, counts, markAsWatched: markWatched }
}
