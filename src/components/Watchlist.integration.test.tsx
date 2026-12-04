/**
 * Integration tests for the To Watch screen (WLI-*).
 *
 * The whole <App /> is rendered with its real hooks, services and jsdom's
 * localStorage; MSW answers the OMDb requests.
 */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { STORAGE_KEY } from '../services/storage'
import { WATCHLIST_KEY } from '../services/watchlist'
import { lookups, resetOmdb, server } from '../test/omdbServer'

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
beforeEach(() => vi.stubEnv('VITE_OMDB_API_KEY', 'test-key'))
afterEach(() => {
  resetOmdb()
  window.localStorage.clear()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})
afterAll(() => server.close())

const TDK = { id: 1, imdb_id: 'tt0468569', imdb_link: 'https://www.imdb.com/title/tt0468569/', added_date: '2025-06-01' }
const SHAWSHANK = { id: 1, imdb_id: 'tt0111161' }

const seedWishes = (items: object[]) => window.localStorage.setItem(WATCHLIST_KEY, JSON.stringify({ version: 1, items }))
const seedWatched = (entries: object[]) => window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, entries }))
const savedIds = (key: string, field: 'items' | 'entries') =>
  (JSON.parse(window.localStorage.getItem(key) ?? `{"${field}":[]}`)[field] as { imdb_id: string }[]).map((x) => x.imdb_id)
const wishIds = () => savedIds(WATCHLIST_KEY, 'items')
const watchedIds = () => savedIds(STORAGE_KEY, 'entries')

const section = () => within(screen.getByRole('region', { name: 'To Watch' }))
const watchedTitles = () => screen.queryAllByRole('heading', { level: 3 }).map((h) => h.textContent)

async function openApp() {
  const user = userEvent.setup()
  render(<App />)
  await waitFor(() => expect(screen.getByRole('status', { hidden: true })).toHaveClass('invisible'))
  return user
}

async function searchToWatch(user: ReturnType<typeof userEvent.setup>, query: string) {
  await user.click(section().getByRole('button', { name: 'Plan a film' }))
  const dialog = within(screen.getByRole('dialog', { name: 'Plan a film' }))
  await user.type(dialog.getByLabelText('Find a film'), query)
  return dialog
}

describe('To Watch screen', () => {
  it('WLI-1 shows an empty state to a first-time visitor', async () => {
    await openApp()
    expect(section().getByText('Nothing to watch yet.')).toBeInTheDocument()
    expect(screen.getByTestId('watchlist-badge')).toHaveTextContent('0')
  })

  it('WLI-2 lists saved films with their OMDb titles and counts them', async () => {
    seedWishes([TDK])
    await openApp()
    expect(section().getByText('The Dark Knight')).toBeInTheDocument()
    expect(screen.getByTestId('watchlist-badge')).toHaveTextContent('1')
    expect(watchedTitles()).toEqual([])
  })

  it('WLI-3 a film can be searched for and added', async () => {
    const user = await openApp()
    const dialog = await searchToWatch(user, 'shawshank')
    await user.click(await dialog.findByRole('button', { name: 'The Shawshank Redemption (1994)' }))

    expect(await section().findByText('The Shawshank Redemption')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(wishIds()).toEqual(['tt0111161'])
    expect(screen.getByTestId('watchlist-badge')).toHaveTextContent('1')
  })

  it('WLI-4 films already on either list cannot be picked', async () => {
    seedWatched([SHAWSHANK])
    seedWishes([TDK])
    const user = await openApp()
    const dialog = await searchToWatch(user, 'dark knight')
    expect(await dialog.findByRole('button', { name: 'The Dark Knight (2008)' })).toBeDisabled()

    await user.clear(dialog.getByLabelText('Find a film'))
    await user.type(dialog.getByLabelText('Find a film'), 'shawshank')
    expect(await dialog.findByRole('button', { name: 'The Shawshank Redemption (1994)' })).toBeDisabled()
  })

  it('WLI-5 "Mark as watched" moves the film and updates both badges without a new lookup', async () => {
    seedWishes([TDK])
    const user = await openApp()
    const before = lookups().length

    await user.click(section().getByRole('button', { name: 'Mark The Dark Knight as watched' }))

    await waitFor(() => expect(watchedTitles()).toEqual(['The Dark Knight']))
    expect(section().getByText('Nothing to watch yet.')).toBeInTheDocument()
    expect(screen.getByTestId('watched-badge')).toHaveTextContent('1')
    expect(screen.getByTestId('watchlist-badge')).toHaveTextContent('0')
    expect(watchedIds()).toEqual(['tt0468569'])
    expect(wishIds()).toEqual([])
    expect(lookups()).toHaveLength(before)
  })

  it('WLI-6 the move is still there after the app is opened again', async () => {
    seedWishes([TDK])
    const user = await openApp()
    await user.click(section().getByRole('button', { name: 'Mark The Dark Knight as watched' }))
    await waitFor(() => expect(wishIds()).toEqual([]))
    cleanup()

    await openApp()
    expect(watchedTitles()).toEqual(['The Dark Knight'])
    expect(screen.getByTestId('watchlist-badge')).toHaveTextContent('0')
  })

  it('WLI-7 a failed save is explained and nothing moves', async () => {
    seedWishes([TDK])
    const user = await openApp()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError')
    })

    await user.click(section().getByRole('button', { name: 'Mark The Dark Knight as watched' }))

    expect(await section().findByRole('alert')).toHaveTextContent("Couldn't save")
    expect(section().getByText('The Dark Knight')).toBeInTheDocument()
    expect(watchedTitles()).toEqual([])
    expect(screen.getByTestId('watchlist-badge')).toHaveTextContent('1')
  })

  it('WLI-8 a film can be removed without being marked as watched', async () => {
    seedWishes([TDK])
    const user = await openApp()
    await user.click(section().getByRole('button', { name: 'Remove The Dark Knight from To Watch' }))
    expect(await section().findByText('Nothing to watch yet.')).toBeInTheDocument()
    expect(wishIds()).toEqual([])
    expect(watchedIds()).toEqual([])
  })

  it('WLI-9 logging a planned film with "Add film" takes it off To Watch', async () => {
    seedWishes([TDK])
    const user = await openApp()
    await user.click(screen.getByRole('button', { name: 'Add film' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Add a film' }))
    await user.type(dialog.getByLabelText('Find a film'), 'dark knight')
    await user.click(await dialog.findByRole('button', { name: 'The Dark Knight (2008)' }))
    await user.click(dialog.getByRole('button', { name: 'Add to watchlist' }))

    await waitFor(() => expect(wishIds()).toEqual([]))
    expect(watchedIds()).toEqual(['tt0468569'])
    expect(await section().findByText('Nothing to watch yet.')).toBeInTheDocument()
    expect(screen.getByTestId('watchlist-badge')).toHaveTextContent('0')
  })
})
