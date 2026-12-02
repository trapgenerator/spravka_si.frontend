import { API_BASE_URL } from '../../config/api'
import type { Deadlines, Portfolio } from './types'
import { STAGES } from './types'

export class ReportError extends Error {
  constructor(
    message: string,
    readonly code = 'NETWORK_ERROR',
    readonly requestId?: string,
  ) {
    super(message)
    this.name = 'ReportError'
  }
}

type JsonObject = Record<string, unknown>
const object = (value: unknown): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value)
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const counts = (value: unknown) => object(value) && Object.values(value).every(count)
const allStages = (value: unknown, stages: readonly string[] = STAGES) =>
  counts(value) && stages.every((stage) => count((value as JsonObject)[stage]))
const invalid = () => new ReportError('Получен неожиданный формат данных. Проверьте версию backend.', 'API_FORMAT_INVALID')

export function decodePortfolio(value: unknown): Portfolio {
  if (
    !object(value) ||
    value.source !== 'jira' ||
    value.is_demo !== false ||
    !text(value.fetched_at) ||
    !count(value.total_initiatives) ||
    !count(value.total_epics) ||
    !allStages(value.by_stage) ||
    !counts(value.by_type) ||
    !counts(value.by_management) ||
    !(value.weekly_change === null || Number.isSafeInteger(value.weekly_change)) ||
    !object(value.quality) ||
    !count(value.quality.epics_without_valid_sap_id) ||
    !count(value.quality.duplicate_sap_ids)
  )
    throw invalid()
  return value as unknown as Portfolio
}

export function decodeDeadlines(value: unknown): Deadlines {
  if (
    !object(value) ||
    value.source !== 'jira' ||
    value.is_demo !== false ||
    !text(value.fetched_at) ||
    !text(value.as_of_date) ||
    !text(value.time_zone) ||
    !text(value.jira_base_url) ||
    !object(value.final_milestones) ||
    !object(value.risks) ||
    !object(value.quality) ||
    !Array.isArray(value.priority_risks)
  )
    throw invalid()
  for (const stage of STAGES.filter((stage) => stage !== 'L6')) {
    const card = value.final_milestones[stage]
    if (
      !object(card) ||
      !['total_epics', 'eligible', 'on_track', 'overdue', 'no_due', 'missing_final', 'duplicate_final', 'invalid_due'].every((key) =>
        count(card[key]),
      ) ||
      !(card.percent_on_track === null || (count(card.percent_on_track) && card.percent_on_track <= 100))
    )
      throw invalid()
  }
  if (
    !['overdue_epics', 'overdue_milestones', 'no_due_epics', 'no_due_milestones', 'upcoming_epics', 'upcoming_milestones'].every((key) =>
      count((value.risks as JsonObject)[key]),
    ) ||
    !allStages(value.risks.overdue_milestones_by_stage) ||
    ![
      'milestones_invalid_due',
      'milestones_unknown_stage',
      'l6_open_previous_stage_milestones',
      'epics_with_closed_final_current_stage',
    ].every((key) => count((value.quality as JsonObject)[key])) ||
    !object(value.quality.examples) ||
    !Object.values(value.quality.examples).every((list) => Array.isArray(list) && list.every(text))
  )
    throw invalid()
  for (const risk of value.priority_risks) {
    if (!object(risk) || !['overdue', 'no_due', 'upcoming'].includes(String(risk.kind)) || !object(risk.detail)) throw invalid()
    const detail = risk.detail
    if (
      !['epic_key', 'epic_stage', 'epic_summary', 'milestone_key', 'milestone_summary'].every((key) => text(detail[key])) ||
      !(detail.epic_assignee === null || text(detail.epic_assignee)) ||
      !(detail.due_date === null || text(detail.due_date)) ||
      !Array.isArray(detail.managements) ||
      !detail.managements.every(text) ||
      !(detail.days_overdue === null || count(detail.days_overdue)) ||
      !(detail.days_until_due === null || Number.isSafeInteger(detail.days_until_due))
    )
      throw invalid()
  }
  return value as unknown as Deadlines
}

const pending = new Map<string, Promise<unknown>>()

function request<T>(endpoint: string, decode: (value: unknown) => T): Promise<T> {
  const existing = pending.get(endpoint)
  if (existing) return existing as Promise<T>
  const work = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/${endpoint}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
      })
      if (!response.headers.get('content-type')?.includes('application/json')) throw invalid()
      const envelope: unknown = await response.json()
      if (!object(envelope)) throw invalid()
      if (!response.ok) {
        const error = object(envelope.error) ? envelope.error : {}
        throw new ReportError(
          text(error.message) ? error.message : 'Backend не смог подготовить данные.',
          text(error.code) ? error.code : `HTTP_${response.status}`,
          text(envelope.request_id) ? envelope.request_id : undefined,
        )
      }
      return decode(envelope.data)
    } catch (error) {
      if (error instanceof ReportError) throw error
      throw new ReportError('Не удалось получить данные. Проверьте доступ к корпоративной сети и повторите запрос.')
    }
  })()
  pending.set(endpoint, work)
  void work.finally(() => pending.delete(endpoint)).catch(() => undefined)
  return work
}

export const getPortfolio = () => request('portfolio', decodePortfolio)
export const getDeadlines = () => request('deadlines', decodeDeadlines)
