/**
 * Header badges — the two counters must show exactly the numbers they are given.
 *
 * Contract (Header is changed in the green phase):
 *   <Header movieCount watchlistCount watchTime />
 *   - data-testid="watched-badge"   shows `movieCount`
 *   - data-testid="watchlist-badge" shows `watchlistCount`, labelled "To Watch"
 */
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Header } from './Header'

const watchTime = { hours: 2, minutes: 30 }
const renderHeader = (movieCount: number, watchlistCount: number) =>
  render(<Header movieCount={movieCount} watchlistCount={watchlistCount} watchTime={watchTime} />)

describe('Header badges', () => {
  it('HDR-1 shows both counts, each in its own badge', () => {
    renderHeader(12, 4)
    expect(screen.getByTestId('watched-badge')).toHaveTextContent('12')
    expect(screen.getByTestId('watched-badge')).toHaveTextContent(/Films Watched/i)
    expect(screen.getByTestId('watchlist-badge')).toHaveTextContent('4')
    expect(screen.getByTestId('watchlist-badge')).toHaveTextContent(/To Watch/i)
  })

  it('HDR-2 the two badges never show each other’s number', () => {
    renderHeader(12, 4)
    expect(screen.getByTestId('watched-badge')).not.toHaveTextContent('4')
    expect(screen.getByTestId('watchlist-badge')).not.toHaveTextContent('12')
  })

  it('HDR-3 shows 0 (not blank) for an empty list', () => {
    renderHeader(0, 0)
    expect(screen.getByTestId('watched-badge')).toHaveTextContent('0')
    expect(screen.getByTestId('watchlist-badge')).toHaveTextContent('0')
  })

  it('HDR-4 follows new props: after a move the badges show watched +1 and watchlist −1', () => {
    const { rerender } = renderHeader(12, 4)
    rerender(<Header movieCount={13} watchlistCount={3} watchTime={watchTime} />)
    expect(screen.getByTestId('watched-badge')).toHaveTextContent('13')
    expect(screen.getByTestId('watchlist-badge')).toHaveTextContent('3')
  })

  it('HDR-5 still shows the watch time', () => {
    renderHeader(12, 4)
    expect(document.body).toHaveTextContent('2h')
    expect(document.body).toHaveTextContent('30m')
  })
})
