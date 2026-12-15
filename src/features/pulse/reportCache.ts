import { API_BASE_URL } from '../../config/api'
import { decodeDeadlines, decodeMovement, decodePortfolio, readReportResponse, ReportError } from './api'
import type { Deadlines, Movement, Portfolio } from './types'

interface CachedSection<T> {
  data: T | null
  error: { code: string; message: string } | null
  updated_at: string | null
  stale: boolean
}

export interface CachedReport {
  scope: 'director_report'
  source: 'jira'
  is_demo: false
  refresh: { running: boolean; generation: string | null; started_at: string | null; finished_at: string | null }
  schedule: { time: '07:30'; time_zone: 'Europe/Moscow'; next_refresh_at: string }
  sections: { portfolio: CachedSection<Portfolio>; deadlines: CachedSection<Deadlines>; movement: CachedSection<Movement> }
}

const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const nullableText = (value: unknown) => value === null || text(value)
const invalid = () => new ReportError('Получен неожиданный формат готовой справки. Проверьте версию backend.', 'API_FORMAT_INVALID')

export function decodeCachedReport(value: unknown): CachedReport {
  if (
    !object(value) ||
    value.scope !== 'director_report' ||
    value.source !== 'jira' ||
    value.is_demo !== false ||
    !object(value.refresh) ||
    typeof value.refresh.running !== 'boolean' ||
    !['generation', 'started_at', 'finished_at'].every((name) => nullableText((value.refresh as Record<string, unknown>)[name])) ||
    !object(value.schedule) ||
    value.schedule.time !== '07:30' ||
    value.schedule.time_zone !== 'Europe/Moscow' ||
    !text(value.schedule.next_refresh_at) ||
    !object(value.sections)
  )
    throw invalid()
  const sections = value.sections
  function section<T>(name: string, decode: (data: unknown) => T): CachedSection<T> {
    const item = sections[name]
    if (
      !object(item) ||
      typeof item.stale !== 'boolean' ||
      !nullableText(item.updated_at) ||
      !(item.error === null || (object(item.error) && text(item.error.code) && text(item.error.message)))
    )
      throw invalid()
    return {
      data: item.data === null ? null : decode(item.data),
      error: item.error as CachedSection<T>['error'],
      updated_at: item.updated_at as string | null,
      stale: item.stale,
    }
  }
  return {
    ...value,
    sections: {
      portfolio: section('portfolio', decodePortfolio),
      deadlines: section('deadlines', decodeDeadlines),
      movement: section('movement', decodeMovement),
    },
  } as CachedReport
}

export async function getCachedReport(signal: AbortSignal, manual = false): Promise<CachedReport> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal.aborted) controller.abort()
  signal.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, 10_000)
  try {
    const response = await fetch(`${API_BASE_URL}/api/v1/report${manual ? '/refresh' : ''}`, {
      method: manual ? 'POST' : 'GET',
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: controller.signal,
    })
    return decodeCachedReport(await readReportResponse(response))
  } catch (error) {
    if (signal.aborted) throw new DOMException('Загрузка отменена', 'AbortError')
    if (error instanceof ReportError) throw error
    throw new ReportError('Не удалось получить готовую справку. Предыдущие данные сохранены на экране.')
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}
