import type { Movie, WatchlistMovie } from '../types/movie'

let nextId = 1

/** Build a fully-populated Movie for tests; override only what matters. */
export function makeMovie(overrides: Partial<Movie> = {}): Movie {
  const id = overrides.id ?? nextId++
  return {
    id,
    imdb_id: `tt${String(id).padStart(7, '0')}`,
    imdb_link: `https://www.imdb.com/title/tt${String(id).padStart(7, '0')}/`,
    name: `Movie ${id}`,
    personal_rating: 0,
    mood_labels: [],
    comments: '',
    rewatch_count: 0,
    watch_date: '',
    watched_with: [],
    watch_location: 0,
    poster: null,
    genre: 'N/A',
    language: 'N/A',
    country: 'N/A',
    year: 'N/A',
    runtime: 'N/A',
    director: 'N/A',
    actors: 'N/A',
    imdb_rating: 'N/A',
    plot: '',
    ...overrides,
  }
}

let nextWatchlistId = 1

/** Build a fully-populated WatchlistMovie for tests; override only what matters. */
export function makeWatchlistMovie(overrides: Partial<WatchlistMovie> = {}): WatchlistMovie {
  const id = overrides.id ?? nextWatchlistId++
  const imdb = `tt${String(id + 5000000).padStart(7, '0')}`
  return {
    id,
    imdb_id: imdb,
    imdb_link: `https://www.imdb.com/title/${imdb}/`,
    name: `Wish ${id}`,
    added_date: '2025-06-01',
    poster: `https://img.example/${imdb}.jpg`,
    genre: 'Drama',
    language: 'English',
    country: 'USA',
    year: '1999',
    runtime: '100 min',
    director: 'N/A',
    actors: 'N/A',
    imdb_rating: '7.5',
    plot: '',
    ...overrides,
  }
}
