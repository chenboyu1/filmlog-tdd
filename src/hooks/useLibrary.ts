import { useCallback, useEffect, useRef, useState } from 'react'
import type { AddMovieResult } from '../services/addMovie'
import { loadMovies } from '../services/movies'
import { fetchOmdbDetails } from '../services/omdb'
import {
  addToWatchlist,
  loadWatchlist,
  loadWatchlistMovies,
  markAsWatched,
  removeFromWatchlist,
  type AddToWatchlistResult,
  type MarkWatchedResult,
  type RemoveFromWatchlistResult,
} from '../services/watchlist'
import type { LoadStatus, Movie, MovieFormInput, WatchlistItem, WatchlistMovie } from '../types/movie'
import { useMovies } from './useMovies'

export interface LibraryDeps {
  loadMovies: () => Promise<Movie[]>
  loadWatchlist: () => Promise<WatchlistMovie[]>
  markAsWatched: (id: number) => Promise<MarkWatchedResult>
  addToWatchlist: (imdbId: string) => Promise<AddToWatchlistResult>
  removeFromWatchlist: (id: number) => Promise<RemoveFromWatchlistResult>
  describe: (item: WatchlistItem) => Promise<WatchlistMovie>
}

const defaults: LibraryDeps = {
  loadMovies: () => loadMovies(),
  loadWatchlist: () => loadWatchlistMovies(),
  markAsWatched: (id) => markAsWatched(id),
  addToWatchlist: (imdbId) => addToWatchlist(imdbId),
  removeFromWatchlist: (id) => removeFromWatchlist(id),
  describe: async (item) => ({ ...item, ...(await fetchOmdbDetails(item)) }),
}

/** Take a film that has just been logged as watched off the saved watchlist. */
async function forgetWish(imdbId: string) {
  const wish = loadWatchlist().find((w) => w.imdb_id === imdbId)
  return wish ? (await removeFromWatchlist(wish.id)).ok : true
}

/**
 * The watched and to-watch lists. The watched list is still managed by
 * useMovies; this hook adds the watchlist and the moves between the two.
 * Dependencies are read once, on mount.
 */
export function useLibrary(overrides: Partial<LibraryDeps> = {}) {
  const [deps] = useState<LibraryDeps>(() => ({ ...defaults, ...overrides }))
  const watched = useMovies(deps.loadMovies)
  const { receiveMovie, addMovie: addWatched } = watched

  const [watchlist, setWatchlist] = useState<WatchlistMovie[]>([])
  const [wishStatus, setWishStatus] = useState<LoadStatus>('loading')
  const [wishError, setWishError] = useState<string>()
  const inFlight = useRef(new Map<number, Promise<MarkWatchedResult>>())

  useEffect(() => {
    let cancelled = false
    deps
      .loadWatchlist()
      .then((loaded) => {
        if (cancelled) return
        setWatchlist(loaded)
        setWishStatus('ready')
      })
      .catch((err: Error) => {
        console.error('Failed to initialize:', err)
        if (cancelled) return
        setWishError(err.message)
        setWishStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [deps])

  const move = useCallback(
    async (id: number) => {
      const wish = watchlist.find((w) => w.id === id)
      const result = await deps.markAsWatched(id)
      if (result.ok && wish) {
        const { added_date: _addedDate, ...film } = wish
        void _addedDate
        // Both updates are batched, so the film is never shown on both lists.
        receiveMovie({ ...film, ...result.entry })
        setWatchlist((current) => current.filter((w) => w.id !== id))
      }
      return result
    },
    [deps, watchlist, receiveMovie],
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

  const addToWatch = useCallback(
    async (imdbId: string): Promise<AddToWatchlistResult> => {
      const result = await deps.addToWatchlist(imdbId)
      if (result.ok) {
        const film = await deps.describe(result.item)
        setWatchlist((current) => [...current, film])
      }
      return result
    },
    [deps],
  )

  const removeFromWatch = useCallback(
    async (id: number): Promise<RemoveFromWatchlistResult> => {
      const result = await deps.removeFromWatchlist(id)
      if (result.ok) setWatchlist((current) => current.filter((w) => w.id !== id))
      return result
    },
    [deps],
  )

  /** "Add film": logging a planned film also takes it off the watchlist. */
  const addMovie = useCallback(
    async (input: MovieFormInput): Promise<AddMovieResult> => {
      const result = await addWatched(input)
      if (result.ok && (await forgetWish(result.movie.imdb_id))) {
        setWatchlist((current) => current.filter((w) => w.imdb_id !== result.movie.imdb_id))
      }
      return result
    },
    [addWatched],
  )

  const statuses = [watched.status, wishStatus]
  const status: LoadStatus = statuses.includes('error') ? 'error' : statuses.includes('loading') ? 'loading' : 'ready'
  const counts = { watched: watched.movies.length, watchlist: watchlist.length }

  return {
    ...watched,
    status,
    error: watched.error ?? wishError,
    watchlist,
    counts,
    addMovie,
    markAsWatched: markWatched,
    addToWatch,
    removeFromWatch,
  }
}
