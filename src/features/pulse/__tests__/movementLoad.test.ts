import { decodeMovementStep, getMovement } from '../movementLoad'
import { movement, movementLoading, movementReady, reply } from './fixtures'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('reads short serial steps, sends the continuation in a POST body and returns only the final report', async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(movementLoading()).mockResolvedValueOnce(movementReady())
  const progress = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  expect(await getMovement({ onProgress: progress })).toEqual(movement)
  expect(progress).toHaveBeenCalledTimes(1)
  expect(progress.mock.calls[0][0].progress.loaded_epics).toBe(10)
  const [url, first] = fetcher.mock.calls[0]
  expect(url).toMatch(/\/api\/v1\/movement\/load$/)
  expect(url).not.toContain('cursor')
  expect(first).toMatchObject({ method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error', body: '{}' })
  expect(first.headers).toEqual({ Accept: 'application/json', 'Content-Type': 'application/json' })
  expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({ cursor: 'synthetic-continuation' })
})

test('retries transient 504 at the same cursor and never restarts from the first page', async () => {
  vi.useFakeTimers()
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(movementLoading())
    .mockResolvedValueOnce(new Response('<html>gateway timeout</html>', { status: 504 }))
    .mockResolvedValueOnce(movementReady())
  vi.stubGlobal('fetch', fetcher)
  const work = getMovement()
  const assertion = expect(work).resolves.toEqual(movement)
  await vi.runAllTimersAsync()
  await assertion
  expect(fetcher).toHaveBeenCalledTimes(3)
  expect(fetcher.mock.calls[1][1].body).toBe(fetcher.mock.calls[2][1].body)
})

test('bounds automatic retries and keeps safe HTML gateway errors', async () => {
  vi.useFakeTimers()
  const fetcher = vi.fn().mockImplementation(() => Promise.resolve(new Response('private-proxy-debug-html', { status: 504 })))
  vi.stubGlobal('fetch', fetcher)
  const assertion = expect(getMovement()).rejects.toMatchObject({ code: 'HTTP_504', status: 504 })
  await vi.runAllTimersAsync()
  await assertion
  expect(fetcher).toHaveBeenCalledTimes(3)
})

test('request timeout aborts the step, and cancellation stops retrying', async () => {
  vi.useFakeTimers()
  const outer = new AbortController()
  let stepSignal: AbortSignal | undefined
  const fetcher = vi.fn().mockImplementation((_url, options: RequestInit) => {
    stepSignal = options.signal as AbortSignal
    return new Promise((_resolve, reject) => stepSignal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))
  })
  vi.stubGlobal('fetch', fetcher)
  const assertion = expect(getMovement({ signal: outer.signal })).rejects.toMatchObject({ name: 'AbortError' })
  await vi.advanceTimersByTimeAsync(15_000)
  expect(stepSignal?.aborted).toBe(true)
  outer.abort()
  await assertion
  await vi.runAllTimersAsync()
  expect(fetcher).toHaveBeenCalledTimes(1)
})

test('expired cursor is not retried automatically', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(
      new Response(
        JSON.stringify({ request_id: 'synthetic-id', error: { code: 'MOVEMENT_CURSOR_EXPIRED', message: 'Начните обновление заново.' } }),
        { status: 409, headers: { 'Content-Type': 'application/json' } },
      ),
    )
  vi.stubGlobal('fetch', fetcher)
  await expect(
    getMovement({ resume: { cursor: 'expired', progress: { loaded_epics: 10, total_epics: 20, phase: 'reading_history' } } }),
  ).rejects.toMatchObject({ code: 'MOVEMENT_CURSOR_EXPIRED', requestId: 'synthetic-id' })
  expect(fetcher).toHaveBeenCalledTimes(1)
})

test.each(['total', 'backwards', 'cursor'])('refuses inconsistent progress: %s', async (kind) => {
  const second =
    kind === 'total' ? movementLoading('next', 11, 21) : kind === 'backwards' ? movementLoading('next', 9, 20) : movementLoading()
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(movementLoading()).mockResolvedValueOnce(second))
  await expect(getMovement()).rejects.toMatchObject({ code: 'API_FORMAT_INVALID' })
})

test('refuses diagnostic samples, partial ready results, demo and false loading zeroes', async () => {
  const envelope = await movementReady().json()
  const ready = envelope.data
  expect(() => decodeMovementStep({ ...ready, scope: 'diagnostic_sample' }, 200)).toThrow()
  expect(() => decodeMovementStep({ ...ready, is_demo: true }, 200)).toThrow()
  expect(() => decodeMovementStep({ ...ready, progress: { ...ready.progress, total_epics: 21 } }, 200)).toThrow()
  expect(() => decodeMovementStep({ ...ready, result: { ...movement, source_epics_received: 19 } }, 200)).toThrow()
  const loading = (await movementLoading('next', 0).json()).data
  expect(() => decodeMovementStep(loading, 202)).toThrow()
  expect(() => decodeMovementStep(ready, 202)).toThrow()
  expect(() => decodeMovementStep({ ...loading, result: movement }, 202)).toThrow()
})

test('can start from an in-memory checkpoint without requesting the initial page', async () => {
  const fetcher = vi.fn().mockResolvedValue(movementReady())
  vi.stubGlobal('fetch', fetcher)
  expect(
    await getMovement({ resume: { cursor: 'resume-here', progress: { loaded_epics: 10, total_epics: 20, phase: 'reading_history' } } }),
  ).toEqual(movement)
  expect(fetcher.mock.calls[0][1].body).toBe('{"cursor":"resume-here"}')
})

test('backend validation errors are returned without trying later steps', async () => {
  const fetcher = vi.fn().mockResolvedValue(reply({}, 422))
  vi.stubGlobal('fetch', fetcher)
  await expect(getMovement()).rejects.toMatchObject({ code: 'HTTP_422' })
  expect(fetcher).toHaveBeenCalledTimes(1)
})
