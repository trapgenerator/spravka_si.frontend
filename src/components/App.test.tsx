import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

import { effectsUnavailable } from '../features/pulse/__tests__/effectsFixtures'
import { deadlines, movement, movementLoading, movementReady, portfolio, reply } from '../features/pulse/__tests__/fixtures'
import { App } from './App'

function missingCache() {
  return new Response('{}', { status: 404, headers: { 'Content-Type': 'application/json' } })
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('renders the reference report with live metrics and honest pending sections', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockImplementation((url: string) =>
        Promise.resolve(
          url.includes('/api/v1/report')
            ? missingCache()
            : url.endsWith('/movement/load')
              ? movementReady()
              : reply(url.endsWith('/effects') ? effectsUnavailable : url.endsWith('/portfolio') ? portfolio : deadlines),
        ),
      ),
  )
  render(<App />)
  expect(await screen.findByText('345')).toBeInTheDocument()
  expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(5)
  expect(screen.getByText('100%')).toBeInTheDocument()
  expect(screen.getByText('89%')).toBeInTheDocument()
  expect(await screen.findByText('Неделя: 30.11.2026 — 06.12.2026 · МСК')).toBeInTheDocument()
  expect(screen.queryByText('Ожидает подключения истории')).not.toBeInTheDocument()
  expect(screen.queryByText(/Общее хранилище ещё не подключено/)).not.toBeInTheDocument()
  expect(screen.queryByText('184')).not.toBeInTheDocument()
  expect(screen.queryByText('8,6 млрд ₽')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Печать' })).toBeInTheDocument()
})

test('one unavailable source does not hide the other or invent zeroes', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockImplementation((url: string) =>
        url.includes('/api/v1/report')
          ? Promise.resolve(missingCache())
          : url.endsWith('/effects')
            ? Promise.resolve(reply(effectsUnavailable))
            : url.endsWith('/portfolio')
              ? Promise.resolve(reply(portfolio))
              : Promise.reject(new Error('offline')),
      ),
  )
  render(<App />)
  expect(await screen.findByText('345')).toBeInTheDocument()
  await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2), { timeout: 4000 })
  expect(screen.getAllByText('Данные не загрузились')).toHaveLength(2)
  expect(screen.queryByText('0%')).not.toBeInTheDocument()
})

test('unverified movement stays unknown while current portfolio and deadlines remain visible', async () => {
  const review = {
    ...movement,
    calculation_status: 'requires_history_review',
    verified_epics: 19,
    first_reached_by_stage: { L1: null, L2: null, L3: null, L4: null, L5: null },
    quality: {
      epics_with_history_issues: 1,
      issues_by_reason: { current_status_mismatch: 1 },
      examples: { current_status_mismatch: ['MAVTO-90003'] },
    },
  }
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockImplementation((url: string) =>
        Promise.resolve(
          url.includes('/api/v1/report')
            ? missingCache()
            : url.endsWith('/movement/load')
              ? movementReady(review)
              : reply(url.endsWith('/effects') ? effectsUnavailable : url.endsWith('/portfolio') ? portfolio : deadlines),
        ),
      ),
  )
  render(<App />)
  const message = await screen.findByText(/История требует проверки/)
  const section = message.closest('section')!
  expect(within(section).getAllByText('—')).toHaveLength(5)
  expect(within(section).queryByText('0')).not.toBeInTheDocument()
  expect(screen.getByText('345')).toBeInTheDocument()
  expect(screen.getByText('89%')).toBeInTheDocument()
})

test('shows progress without partial metrics and retries only movement from the last successful page', async () => {
  let step = 0
  const bodies: unknown[] = []
  const fetcher = vi.fn().mockImplementation((url: string, options: RequestInit) => {
    if (url.includes('/api/v1/report')) return Promise.resolve(missingCache())
    if (!url.endsWith('/movement/load'))
      return Promise.resolve(reply(url.endsWith('/effects') ? effectsUnavailable : url.endsWith('/portfolio') ? portfolio : deadlines))
    bodies.push(JSON.parse(options.body as string))
    step++
    if (step === 1) return Promise.resolve(movementLoading())
    // Non-transient failure is displayed immediately, and manual retry resumes.
    if (step === 2) return Promise.resolve(reply({ ignored: true }, 403))
    return Promise.resolve(movementReady())
  })
  vi.stubGlobal('fetch', fetcher)
  render(<App />)
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('Получено эпиков: 10 из 20')
  expect(screen.queryByText(/Неделя:/)).not.toBeInTheDocument()
  expect(screen.getByText('345')).toBeInTheDocument()
  expect(screen.getByText('89%')).toBeInTheDocument()
  fireEvent.click(within(alert).getByRole('button', { name: 'Повторить запрос' }))
  expect(await screen.findByText(/Неделя:/)).toBeInTheDocument()
  expect(bodies).toEqual([{}, { cursor: 'synthetic-continuation' }, { cursor: 'synthetic-continuation' }])
  expect(fetcher.mock.calls.filter(([url]) => url.endsWith('/portfolio'))).toHaveLength(1)
  expect(fetcher.mock.calls.filter(([url]) => url.endsWith('/deadlines'))).toHaveLength(1)
})

test('loading reports progress while the other report sources stay visible, and unmount aborts it', async () => {
  let signal: AbortSignal | undefined
  let reads = 0
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((url: string, options: RequestInit) => {
      if (url.includes('/api/v1/report')) return Promise.resolve(missingCache())
      if (!url.endsWith('/movement/load'))
        return Promise.resolve(reply(url.endsWith('/effects') ? effectsUnavailable : url.endsWith('/portfolio') ? portfolio : deadlines))
      if (++reads === 1) return Promise.resolve(movementLoading())
      signal = options.signal as AbortSignal
      return new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))
    }),
  )
  const view = render(<App />)
  expect(await screen.findByText(/История эпиков: 10 из 20/)).toBeInTheDocument()
  expect(screen.queryByText(/Неделя:/)).not.toBeInTheDocument()
  expect(screen.getByText('345')).toBeInTheDocument()
  view.unmount()
  expect(signal?.aborted).toBe(true)
})
import '@testing-library/jest-dom/vitest'
