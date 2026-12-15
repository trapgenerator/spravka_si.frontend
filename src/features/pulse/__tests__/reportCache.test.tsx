import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react'

import { Report } from '../Report'
import { decodeCachedReport } from '../reportCache'
import { useReport } from '../useReport'
import { cachedReport, deadlines, portfolio, reply } from './fixtures'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('opens the prepared report without starting a Jira load or hidden effects requests', async () => {
  const fetcher = vi.fn().mockImplementation(() => Promise.resolve(reply(cachedReport())))
  vi.stubGlobal('fetch', fetcher)
  const view = renderHook(useReport)
  await waitFor(() => expect(view.result.current.portfolio.data).toEqual(portfolio))
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(fetcher.mock.calls[0][0]).toMatch(/\/api\/v1\/report$/)
  expect(view.result.current.schedule?.time).toBe('07:30')
  expect(view.result.current.busy).toBe(false)
})

test('manual refresh keeps the ready report and polls until completion', async () => {
  vi.useFakeTimers()
  const fetcher = vi
    .fn()
    .mockImplementationOnce(() => Promise.resolve(reply(cachedReport())))
    .mockImplementationOnce(() => Promise.resolve(reply(cachedReport(true))))
    .mockImplementationOnce(() => Promise.resolve(reply(cachedReport())))
  vi.stubGlobal('fetch', fetcher)
  const view = renderHook(useReport)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0)
  })
  await act(async () => {
    view.result.current.refresh()
  })
  expect(view.result.current.portfolio.data).toEqual(portfolio)
  expect(view.result.current.busy).toBe(true)
  expect(fetcher.mock.calls[1][0]).toMatch(/\/api\/v1\/report\/refresh$/)
  expect(fetcher.mock.calls[1][1].method).toBe('POST')
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1500)
  })
  expect(view.result.current.busy).toBe(false)
  expect(view.result.current.deadlines.data).toEqual(deadlines)
})

test('network failure preserves ready metrics and never starts a duplicate legacy load', async () => {
  const fetcher = vi
    .fn()
    .mockImplementationOnce(() => Promise.resolve(reply(cachedReport())))
    .mockRejectedValueOnce(new TypeError('synthetic network failure'))
  vi.stubGlobal('fetch', fetcher)
  const view = renderHook(useReport)
  await waitFor(() => expect(view.result.current.portfolio.data).toEqual(portfolio))
  act(() => view.result.current.refresh())
  await waitFor(() => expect(view.result.current.movement.error?.code).toBe('NETWORK_ERROR'))
  expect(view.result.current.movement.data?.verified_epics).toBe(20)
  expect(view.result.current.movement.stale).toBe(true)
  expect(fetcher).toHaveBeenCalledTimes(2)
})

test('cache decoding keeps quality controls and rejects partial, demo and malformed data', () => {
  expect(decodeCachedReport(cachedReport()).sections.portfolio.data).toEqual(portfolio)
  expect(() => decodeCachedReport({ ...cachedReport(), sections: {} })).toThrow()
  expect(() => decodeCachedReport({ ...cachedReport(), is_demo: true })).toThrow()
  const invalid = structuredClone(cachedReport())
  invalid.sections.movement.data.verified_epics = 0
  expect(() => decodeCachedReport(invalid)).toThrow()
})

test('director screen hides block 3 and digital management and shows milestone names in blocks 5 and 6', async () => {
  const data = cachedReport()
  data.sections.portfolio.data = { ...portfolio, by_management: { ...portfolio.by_management, 'Перспективный инжиниринг': 1 } }
  data.sections.deadlines.data = {
    ...deadlines,
    risks: {
      ...deadlines.risks,
      overdue_final_epics: 10,
      overdue_other_only_epics: 0,
      overdue_final_not_in_risks_epics: 0,
      overdue_epics_by_stage: { L3: 5, L4: 5 },
    },
  }
  const fetcher = vi.fn().mockImplementation(() => Promise.resolve(reply(data)))
  vi.stubGlobal('fetch', fetcher)
  render(<Report />)
  await screen.findByText('Обновление каждый день в 07:30 МСК')
  expect(screen.queryByText('Эффекты портфеля с конверсией')).not.toBeInTheDocument()
  expect(screen.queryByText('Перспективный инжиниринг')).not.toBeInTheDocument()
  expect(screen.getAllByText(/Веха: L4. Тестовая итоговая веха/)).toHaveLength(2)
  expect(screen.getByText('Сверка с блоком 4:')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Обновить' })).toBeEnabled()
  expect(fetcher).toHaveBeenCalledTimes(1)
})
