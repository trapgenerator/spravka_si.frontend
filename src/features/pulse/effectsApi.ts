import { API_BASE_URL } from '../../config/api'
import { readReportResponse, ReportError } from './api'

export interface EffectsDataset {
  revision: string
  period: string
  uploaded_at: string
  source_rows: number
  source_sap_ids: number
}
export interface EffectsSource {
  storage_status: 'ready' | 'not_configured'
  upload_available: boolean
  dataset: EffectsDataset | null
}
export interface EffectValue {
  status: 'calculated' | 'requires_review'
  amount_million_rub: string | null
  problems: Record<
    'epics_without_sap_id' | 'sap_ids_missing_in_file' | 'rows_without_amount' | 'sap_ids_with_conflicting_coefficients',
    number
  >
}
export interface EffectsReport {
  source: 'uploaded_xlsb_and_jira'
  is_demo: false
  unit: 'million_rub'
  dataset: EffectsDataset
  jira_fetched_at: string
  portfolio_sap_ids: number
  matched_sap_ids: number
  matched_rows: number
  variants: Record<'file_conversion' | 'jira_conversion', Record<'2027' | '2030', EffectValue>>
}

const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const count = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
const invalid = () => new ReportError('Сервер вернул неподходящие данные эффектов.', 'API_FORMAT_INVALID')
const decimal = (value: unknown): value is string => typeof value === 'string' && /^-?\d{1,24}(\.\d{1,360})?$/.test(value)
function dataset(value: unknown): value is EffectsDataset {
  return (
    object(value) &&
    typeof value.revision === 'string' &&
    /^[0-9a-f-]{36}$/.test(value.revision) &&
    typeof value.period === 'string' &&
    /^20\d\d-(0[1-9]|1[0-2])$/.test(value.period) &&
    typeof value.uploaded_at === 'string' &&
    Number.isFinite(Date.parse(value.uploaded_at)) &&
    count(value.source_rows) &&
    value.source_rows > 0 &&
    count(value.source_sap_ids) &&
    value.source_sap_ids > 0 &&
    value.source_sap_ids <= value.source_rows
  )
}

export function decodeEffectsSource(value: unknown): EffectsSource {
  if (
    !object(value) ||
    !['ready', 'not_configured'].includes(String(value.storage_status)) ||
    typeof value.upload_available !== 'boolean' ||
    !(value.dataset === null || dataset(value.dataset)) ||
    (value.storage_status === 'not_configured' && (value.upload_available || value.dataset !== null))
  )
    throw invalid()
  return value as unknown as EffectsSource
}

export function decodeEffectsReport(value: unknown): EffectsReport {
  if (
    !object(value) ||
    value.source !== 'uploaded_xlsb_and_jira' ||
    value.is_demo !== false ||
    value.unit !== 'million_rub' ||
    !dataset(value.dataset) ||
    typeof value.jira_fetched_at !== 'string' ||
    !Number.isFinite(Date.parse(value.jira_fetched_at)) ||
    !count(value.portfolio_sap_ids) ||
    !count(value.matched_sap_ids) ||
    value.matched_sap_ids > value.portfolio_sap_ids ||
    !count(value.matched_rows) ||
    !object(value.variants)
  )
    throw invalid()
  for (const method of ['file_conversion', 'jira_conversion']) {
    const years = value.variants[method]
    if (!object(years)) throw invalid()
    for (const year of ['2027', '2030']) {
      const item = years[year]
      if (!object(item) || !object(item.problems)) throw invalid()
      const problems = ['epics_without_sap_id', 'sap_ids_missing_in_file', 'rows_without_amount', 'sap_ids_with_conflicting_coefficients']
      if (!problems.every((key) => count((item.problems as Record<string, unknown>)[key]))) throw invalid()
      const complete = problems.every((key) => item.problems && (item.problems as Record<string, unknown>)[key] === 0)
      if (
        item.status !== (complete ? 'calculated' : 'requires_review') ||
        (complete ? !decimal(item.amount_million_rub) : item.amount_million_rub !== null)
      )
        throw invalid()
    }
  }
  return value as unknown as EffectsReport
}

async function request<T>(path: string, decode: (value: unknown) => T, signal: AbortSignal, options?: RequestInit): Promise<T> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/v1/${path}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      ...options,
      signal,
    })
    return decode(await readReportResponse(response))
  } catch (error) {
    if (error instanceof ReportError || signal.aborted) throw error
    throw new ReportError('Не удалось получить подтверждение от сервера. Обновите раздел и проверьте, какой месяц загружен.')
  }
}

export const getEffectsSource = (signal: AbortSignal) => request('effects', decodeEffectsSource, signal)
export const getEffectsReport = (signal: AbortSignal) => request('effects/report', decodeEffectsReport, signal)
export function uploadEffects(file: File, period: string, code: string, revision: string | null, signal: AbortSignal) {
  if (!file.name.toLowerCase().endsWith('.xlsb')) throw new ReportError('Выберите файл XLSB.')
  if (file.size > 16 * 1024 * 1024) throw new ReportError('Размер файла превышает 16 МБ.')
  if (!/^[\x21-\x7e]{32,256}$/.test(code)) throw new ReportError('Проверьте код загрузки ответственного.')
  const query = new URLSearchParams({ period, revision: revision ?? 'none' })
  return request(`effects/upload?${query}`, decodeEffectsSource, signal, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/octet-stream', Authorization: `Bearer ${code}` },
    body: file,
  })
}
