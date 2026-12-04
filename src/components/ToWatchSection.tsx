import { useRef, useState } from 'react'
import { placeholderPoster } from '../lib/placeholder'
import type { AddToWatchlistResult, MarkWatchedResult, RemoveFromWatchlistResult } from '../services/watchlist'
import type { WatchlistMovie } from '../types/movie'
import { PlusIcon } from './icons'
import { PlanFilmDialog } from './PlanFilmDialog'
import { PosterImage } from './PosterImage'

interface ToWatchSectionProps {
  films: WatchlistMovie[]
  /** IMDb ids already in the watched list. */
  watchedIds: string[]
  onAdd: (imdbId: string) => Promise<AddToWatchlistResult>
  onMarkWatched: (id: number) => Promise<MarkWatchedResult>
  onRemove: (id: number) => Promise<RemoveFromWatchlistResult>
}

const MESSAGES = {
  missing: 'This film is no longer on your To Watch list. Reload the page.',
  storage: "Couldn't save. Your browser storage may be full or blocked.",
}

const button = 'cursor-pointer rounded-full border px-3 py-1.5 text-[0.72rem] font-semibold transition-all disabled:cursor-default disabled:opacity-60'

/** Films the visitor plans to watch, each one click away from the watched list. */
export function ToWatchSection({ films, watchedIds, onAdd, onMarkWatched, onRemove }: ToWatchSectionProps) {
  const [planning, setPlanning] = useState(false)
  const [error, setError] = useState<string>()

  async function run(action: () => Promise<{ ok: true } | { ok: false; reason: 'missing' | 'storage' }>) {
    setError(undefined)
    const result = await action()
    if (!result.ok) setError(MESSAGES[result.reason])
  }

  return (
    <section aria-label="To Watch" className="relative z-1 mx-auto max-w-[1320px] px-10 pt-10 max-tablet:px-6 max-tablet:pt-7">
      <div className="mb-5 flex items-center justify-between gap-4">
        <h2 className="text-[0.68rem] font-bold tracking-[0.2em] text-ink-secondary uppercase">To Watch</h2>
        <button
          type="button"
          onClick={() => setPlanning(true)}
          className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-line-medium px-4.5 py-2 text-[0.8rem] font-bold text-ink-secondary transition-all hover:text-gold"
        >
          <PlusIcon />
          Plan a film
        </button>
      </div>

      {error && (
        <p role="alert" className="mb-4 text-[0.8rem] text-[#e0a0b0]">
          {error}
        </p>
      )}

      {films.length === 0 ? (
        <p className="text-[0.85rem] text-ink-secondary">Nothing to watch yet.</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4 max-phone:grid-cols-1">
          {films.map((film) => (
            <Wish
              key={film.id}
              film={film}
              onMarkWatched={() => run(() => onMarkWatched(film.id))}
              onRemove={() => run(() => onRemove(film.id))}
            />
          ))}
        </ul>
      )}

      {planning && (
        <PlanFilmDialog
          watchedIds={watchedIds}
          plannedIds={films.map((f) => f.imdb_id)}
          onAdd={onAdd}
          onClose={() => setPlanning(false)}
        />
      )}
    </section>
  )
}

function Wish({ film, onMarkWatched, onRemove }: { film: WatchlistMovie; onMarkWatched: () => Promise<void>; onRemove: () => Promise<void> }) {
  const [pending, setPending] = useState(false)
  const busy = useRef(false)

  async function once(action: () => Promise<void>) {
    if (busy.current) return
    busy.current = true
    setPending(true)
    await action()
    busy.current = false
    setPending(false)
  }

  return (
    <li className="flex gap-3.5 rounded-lg border border-line-subtle bg-card p-3">
      <PosterImage
        src={film.poster}
        fallback={placeholderPoster(64, 96, 'N/A', '0f1222', '4e5570')}
        alt=""
        className="h-24 w-16 shrink-0 rounded-[4px] bg-elevated object-cover"
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="truncate font-display text-[1rem] font-bold text-ink">{film.name}</p>
        {film.year !== 'N/A' && <p className="text-[0.74rem] text-ink-secondary">{film.year}</p>}
        <div className="mt-auto flex flex-wrap gap-2 pt-2">
          <button
            type="button"
            disabled={pending}
            onClick={() => void once(onMarkWatched)}
            aria-label={`Mark ${film.name} as watched`}
            className={`${button} border-[rgba(196,148,58,0.45)] bg-[rgba(196,148,58,0.1)] text-gold`}
          >
            Mark as watched
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => void once(onRemove)}
            aria-label={`Remove ${film.name} from To Watch`}
            className={`${button} border-line-medium text-ink-secondary hover:text-ink`}
          >
            Remove
          </button>
        </div>
      </div>
    </li>
  )
}
