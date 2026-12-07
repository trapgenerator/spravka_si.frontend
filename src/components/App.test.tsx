import { cleanup, render, screen, waitFor, within } from '@testing-library/react'

import { deadlines, movement, portfolio, reply } from '../features/pulse/__tests__/fixtures'
import { App } from './App'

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
        Promise.resolve(reply(url.endsWith('/portfolio') ? portfolio : url.endsWith('/movement') ? movement : deadlines)),
      ),
  )
  render(<App />)
  expect(await screen.findByText('345')).toBeInTheDocument()
  expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(6)
  expect(screen.getByText('100%')).toBeInTheDocument()
  expect(screen.getByText('89%')).toBeInTheDocument()
  expect(await screen.findByText('Неделя: 30.11.2026 — 06.12.2026 · МСК')).toBeInTheDocument()
  expect(screen.queryByText('Ожидает подключения истории')).not.toBeInTheDocument()
  expect(screen.getAllByText('Excel map_cv ещё не подключён')).toHaveLength(2)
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
        url.endsWith('/portfolio') ? Promise.resolve(reply(portfolio)) : Promise.reject(new Error('offline')),
      ),
  )
  render(<App />)
  expect(await screen.findByText('345')).toBeInTheDocument()
  await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2))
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
        Promise.resolve(reply(url.endsWith('/portfolio') ? portfolio : url.endsWith('/movement') ? review : deadlines)),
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
import '@testing-library/jest-dom/vitest'
