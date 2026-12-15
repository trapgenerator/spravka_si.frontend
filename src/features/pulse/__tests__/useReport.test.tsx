import { act, cleanup, renderHook, waitFor } from '@testing-library/react'

import { useReport } from '../useReport'
import { deadlines, movementLoading, movementReady, portfolio, reply } from './fixtures'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('expired continuation is cleared and the next retry starts a fresh movement load', async () => {
  const bodies: unknown[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((url: string, options: RequestInit) => {
      if (url.includes('/api/v1/report'))
        return Promise.resolve(new Response('{}', { status: 404, headers: { 'Content-Type': 'application/json' } }))
      if (!url.endsWith('/movement/load')) return Promise.resolve(reply(url.endsWith('/portfolio') ? portfolio : deadlines))
      bodies.push(JSON.parse(options.body as string))
      if (bodies.length === 1) return Promise.resolve(movementLoading())
      if (bodies.length === 2)
        return Promise.resolve(
          new Response(JSON.stringify({ error: { code: 'MOVEMENT_CURSOR_EXPIRED', message: 'Начните обновление заново.' } }), {
            status: 409,
            headers: { 'Content-Type': 'application/json' },
          }),
        )
      return Promise.resolve(movementReady())
    }),
  )
  const view = renderHook(useReport)
  await waitFor(() => expect(view.result.current.movement.error?.code).toBe('MOVEMENT_CURSOR_EXPIRED'))
  expect(view.result.current.movement.progress).toBeUndefined()
  act(() => view.result.current.retryMovement())
  await waitFor(() => expect(view.result.current.movement.data?.source_epics_received).toBe(20))
  expect(bodies).toEqual([{}, { cursor: 'synthetic-continuation' }, {}])
  expect(view.result.current.portfolio.data).toEqual(portfolio)
})

test('full refresh aborts the old request and a late old result cannot overwrite the new report', async () => {
  let release: ((response: Response) => void) | undefined
  let oldSignal: AbortSignal | undefined
  let movementReads = 0
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((url: string, options: RequestInit) => {
      if (url.includes('/api/v1/report'))
        return Promise.resolve(new Response('{}', { status: 404, headers: { 'Content-Type': 'application/json' } }))
      if (!url.endsWith('/movement/load')) return Promise.resolve(reply(url.endsWith('/portfolio') ? portfolio : deadlines))
      if (++movementReads === 1) {
        oldSignal = options.signal as AbortSignal
        // Simulate a transport that ignores cancellation and still completes late.
        return new Promise<Response>((resolve) => {
          release = resolve
        })
      }
      return Promise.resolve(movementReady())
    }),
  )
  const view = renderHook(useReport)
  await waitFor(() => expect(movementReads).toBe(1))
  act(() => view.result.current.refresh())
  await waitFor(() => expect(view.result.current.movement.data?.source_epics_received).toBe(20))
  expect(oldSignal?.aborted).toBe(true)
  await act(async () => {
    release?.(movementLoading('stale', 1, 200))
  })
  expect(view.result.current.movement.progress).toBeUndefined()
  expect(view.result.current.movement.data?.source_epics_received).toBe(20)
  expect(view.result.current.movement.error).toBeNull()
  expect(movementReads).toBe(2)
})
