import { API_BASE_URL } from '../../config/api'
import { decodeMovement, readReportResponse, ReportError } from './api'
import type { Movement, MovementContinuation, MovementProgress } from './types'

const STEP_TIMEOUT_MS = 15_000
const MAX_STEPS = 2021 // At most 2000 one-epic pages plus 20 fallback requests.
const invalid = () => new ReportError('Получен неожиданный формат загрузки movement. Проверьте версию backend.', 'API_FORMAT_INVALID')
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 2000

type Step = { status: 'loading'; continuation: MovementContinuation } | { status: 'ready'; result: Movement; progress: MovementProgress }

export function decodeMovementStep(value: unknown, status: number): Step {
  if (!object(value) || value.scope !== 'full_registry' || value.source !== 'jira' || value.is_demo !== false || !object(value.progress))
    throw invalid()
  const progress = value.progress
  if (!count(progress.loaded_epics) || !count(progress.total_epics) || progress.loaded_epics > progress.total_epics) throw invalid()
  if (value.status === 'loading') {
    if (
      status !== 202 ||
      value.result !== null ||
      typeof value.cursor !== 'string' ||
      value.cursor.length < 1 ||
      value.cursor.length > 262144 ||
      !['reading_history', 'checking_history'].includes(String(progress.phase)) ||
      progress.loaded_epics === 0 ||
      (progress.phase === 'reading_history' && progress.loaded_epics === progress.total_epics)
    )
      throw invalid()
    return { status: 'loading', continuation: { cursor: value.cursor, progress: progress as unknown as MovementProgress } }
  }
  if (
    value.status !== 'ready' ||
    status !== 200 ||
    value.cursor !== null ||
    progress.phase !== 'complete' ||
    progress.loaded_epics !== progress.total_epics
  )
    throw invalid()
  const result = decodeMovement(value.result)
  if (result.source_epics_received !== progress.total_epics) throw invalid()
  return { status: 'ready', result, progress: progress as unknown as MovementProgress }
}

function cancelled(): never {
  throw new DOMException('Загрузка отменена', 'AbortError')
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Загрузка отменена', 'AbortError'))
    const abort = () => {
      clearTimeout(timer)
      reject(new DOMException('Загрузка отменена', 'AbortError'))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', abort, { once: true })
  })
}

async function requestStep(cursor: string | undefined, signal?: AbortSignal): Promise<Step> {
  if (signal?.aborted) cancelled()
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal?.addEventListener('abort', abort, { once: true })
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, STEP_TIMEOUT_MS)
  try {
    const response = await fetch(`${API_BASE_URL}/api/v1/movement/load`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(cursor ? { cursor } : {}),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: controller.signal,
    })
    const value = await readReportResponse(response)
    if (signal?.aborted) cancelled()
    if (timedOut) throw new ReportError('Сервер не ответил вовремя. Можно продолжить загрузку.', 'REQUEST_TIMEOUT')
    return decodeMovementStep(value, response.status)
  } catch (error) {
    if (signal?.aborted) cancelled()
    if (timedOut) throw new ReportError('Сервер не ответил вовремя. Можно продолжить загрузку.', 'REQUEST_TIMEOUT')
    if (error instanceof ReportError) throw error
    throw new ReportError('Не удалось получить данные. Проверьте корпоративную сеть и повторите загрузку.')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

const transient = (error: unknown) =>
  error instanceof ReportError &&
  ['NETWORK_ERROR', 'REQUEST_TIMEOUT', 'JIRA_TIMEOUT', 'JIRA_UNREACHABLE', 'HTTP_502', 'HTTP_503', 'HTTP_504'].includes(error.code)

export async function getMovement(
  options: {
    resume?: MovementContinuation
    signal?: AbortSignal
    onProgress?: (continuation: MovementContinuation) => void
  } = {},
): Promise<Movement> {
  let previous = options.resume
  for (let steps = 0; steps < MAX_STEPS; steps++) {
    let step: Step | undefined
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        step = await requestStep(previous?.cursor, options.signal)
        break
      } catch (error) {
        if (attempt === 2 || !transient(error)) throw error
        await pause(500 * (attempt + 1), options.signal)
      }
    }
    if (!step) throw invalid()
    const progress = step.status === 'ready' ? step.progress : step.continuation.progress
    if (previous && (progress.total_epics !== previous.progress.total_epics || progress.loaded_epics < previous.progress.loaded_epics))
      throw invalid()
    if (step.status === 'ready') return step.result
    if (step.continuation.cursor === previous?.cursor) throw invalid()
    previous = step.continuation
    options.onProgress?.(previous)
  }
  throw new ReportError('Превышено допустимое число шагов загрузки. Обновите отчёт заново.', 'MOVEMENT_LOAD_LIMIT')
}
