import type { EffectsReport, EffectsSource } from '../effectsApi'

export const effectsUnavailable: EffectsSource = { storage_status: 'not_configured', upload_available: false, dataset: null }
export const effectsSource: EffectsSource = {
  storage_status: 'ready',
  upload_available: true,
  dataset: {
    revision: '11111111-1111-4111-8111-111111111111',
    period: '2026-12',
    uploaded_at: '2026-12-07T12:00:00Z',
    source_rows: 2,
    source_sap_ids: 1,
  },
}
const value = (amount: string) => ({
  status: 'calculated' as const,
  amount_million_rub: amount,
  problems: { epics_without_sap_id: 0, sap_ids_missing_in_file: 0, rows_without_amount: 0, sap_ids_with_conflicting_coefficients: 0 },
})
export const effectsReport: EffectsReport = {
  source: 'uploaded_xlsb_and_jira',
  is_demo: false,
  unit: 'million_rub',
  dataset: effectsSource.dataset!,
  jira_fetched_at: '2026-12-07T12:01:00Z',
  portfolio_sap_ids: 1,
  matched_sap_ids: 1,
  matched_rows: 2,
  variants: {
    file_conversion: { '2027': value('12.5'), '2030': value('25') },
    jira_conversion: { '2027': value('10'), '2030': value('20') },
  },
}
