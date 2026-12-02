import { cleanup, render, screen, waitFor } from '@testing-library/react'

import { deadlines, portfolio, reply } from '../features/pulse/__tests__/fixtures'
import { App } from './App'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('renders the reference report with live metrics and honest pending sections', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((url: string) => Promise.resolve(reply(url.endsWith('/portfolio') ? portfolio : deadlines))),
  )
  render(<App />)
  expect(await screen.findByText('345')).toBeInTheDocument()
  expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(6)
  expect(screen.getByText('100%')).toBeInTheDocument()
  expect(screen.getByText('89%')).toBeInTheDocument()
  expect(screen.getByText('Ожидает подключения истории')).toBeInTheDocument()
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
  await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())
  expect(screen.getByText('Данные не загрузились')).toBeInTheDocument()
  expect(screen.queryByText('0%')).not.toBeInTheDocument()
})
import '@testing-library/jest-dom/vitest'
