import type { FormEvent } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'

import { ReportError } from './api'
import type { EffectsReport, EffectsSource, EffectValue } from './effectsApi'
import { getEffectsReport, getEffectsSource, uploadEffects } from './effectsApi'
import { number, updated } from './format'
import styles from './Report.module.css'

const methods = [
  ['file_conversion', 'Конверсия из файла'],
  ['jira_conversion', 'По текущим стадиям Jira'],
] as const
const problemLabels: Record<keyof EffectValue['problems'], string> = {
  epics_without_sap_id: 'Эпиков без SAP ID',
  sap_ids_missing_in_file: 'SAP ID нет в файле',
  rows_without_amount: 'Строк без суммы за этот год',
  sap_ids_with_conflicting_coefficients: 'SAP ID с разными коэффициентами стадий',
}

export function effectMoney(value: string | null) {
  if (value === null) return '—'
  // Round for display with integer arithmetic; calculation stays on backend.
  const negative = value.startsWith('-')
  const [whole, fraction = ''] = value.replace(/^-/, '').split('.')
  let cents = BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2))
  if (Number((fraction + '000')[2]) >= 5) cents++
  if (cents === 0n && /[1-9]/.test(value)) return negative ? '≈ −0,00' : '≈ 0,00'
  const amount = (cents / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')
  const decimal = (cents % 100n).toString().padStart(2, '0')
  return `${negative && cents !== 0n ? '−' : ''}${amount},${decimal}`
}

export function EffectsBlock({ refreshKey }: { refreshKey: number }) {
  const [source, setSource] = useState<EffectsSource | null>(null)
  const [report, setReport] = useState<EffectsReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const current = useRef(0)
  const abort = useRef<AbortController | null>(null)
  const uploadAbort = useRef<AbortController | null>(null)
  const uploadingRef = useRef(false)

  const calculate = useCallback(async (next: EffectsSource, signal: AbortSignal, version: number) => {
    if (!next.dataset) {
      if (current.current === version) setReport(null)
      return
    }
    const result = await getEffectsReport(signal)
    if (current.current !== version) return
    // A concurrent replacement must never label an old result as a new month.
    if (result.dataset.revision !== next.dataset.revision) {
      throw new ReportError('Общий файл изменился во время расчёта. Обновите раздел.')
    }
    setReport(result)
  }, [])
  const refresh = useCallback(() => {
    if (uploadingRef.current) return
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    const version = ++current.current
    setLoading(true)
    setError(null)
    setNotice(null)
    setReport(null)
    void (async () => {
      try {
        const next = await getEffectsSource(controller.signal)
        if (current.current !== version) return
        setSource(next)
        await calculate(next, controller.signal, version)
      } catch (failure) {
        if (current.current === version && !controller.signal.aborted)
          setError(failure instanceof ReportError ? failure.message : 'Не удалось загрузить эффекты.')
      } finally {
        if (current.current === version) setLoading(false)
      }
    })()
  }, [calculate])
  useEffect(() => {
    refresh()
  }, [refresh, refreshKey])
  useEffect(
    () => () => {
      current.current++
      abort.current?.abort()
      uploadAbort.current?.abort()
    },
    [],
  )

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (uploadingRef.current || !source) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const file = (form.elements.namedItem('file') as HTMLInputElement).files?.[0]
    if (!(file instanceof File) || !file.size) {
      setError('Выберите непустой файл XLSB.')
      return
    }
    const code = String(fields.get('code') ?? '')
    const period = String(fields.get('period') ?? '')
    // Credential is used for one request only, never persisted in browser.
    const password = form.elements.namedItem('code') as HTMLInputElement
    password.value = ''
    abort.current?.abort()
    const controller = new AbortController()
    uploadAbort.current = controller
    const version = ++current.current
    uploadingRef.current = true
    setUploading(true)
    setLoading(false)
    setError(null)
    setNotice(null)
    try {
      const next = await uploadEffects(file, period, code, source.dataset?.revision ?? null, controller.signal)
      if (controller.signal.aborted || current.current !== version) return
      setSource(next)
      setReport(null)
      setOpen(false)
      setNotice('Общий набор заменён. Данные доступны всем пользователям.')
      setLoading(true)
      await calculate(next, controller.signal, version)
    } catch (failure) {
      if (!controller.signal.aborted && current.current === version)
        setError(failure instanceof ReportError ? failure.message : 'Загрузка не завершилась. Обновите раздел и проверьте текущий месяц.')
    } finally {
      uploadingRef.current = false
      if (!controller.signal.aborted && current.current === version) {
        setUploading(false)
        setLoading(false)
      }
    }
  }

  return (
    <div className={styles.effectsBlock}>
      <div className={styles.effectsToolbar}>
        <p className={styles.mini}>
          {source?.dataset ? `Отчёт за ${source.dataset.period.split('-').reverse().join('.')}` : 'Месячный отчёт по эффектам'}
        </p>
        <div>
          <button type='button' disabled={loading || uploading} onClick={refresh}>
            Обновить эффекты
          </button>
          <button type='button' disabled={!source?.upload_available || loading || uploading} onClick={() => setOpen(!open)}>
            {open ? 'Закрыть загрузку' : 'Загрузить данные эффектов'}
          </button>
        </div>
      </div>
      {source?.storage_status === 'not_configured' && (
        <p className={styles.mini}>Общее хранилище ещё не подключено. Загрузка пока недоступна.</p>
      )}
      {source?.storage_status === 'ready' && !source.dataset && <p className={styles.mini}>Файл ещё не загружен.</p>}
      {source?.storage_status === 'ready' && !source.upload_available && (
        <p className={styles.mini}>Доступ ответственного к загрузке ещё не настроен.</p>
      )}
      {open && source?.upload_available && (
        <form className={styles.effectsUpload} onSubmit={(event) => void submit(event)}>
          <p>Новый файл целиком заменит предыдущий набор для всех пользователей. При ошибке проверки прежние данные сохранятся.</p>
          <label>
            Месяц отчёта
            <input
              name='period'
              type='month'
              min='2000-01'
              max='2099-12'
              required
              defaultValue={source.dataset?.period ?? new Date().toISOString().slice(0, 7)}
              disabled={uploading}
            />
          </label>
          <label>
            Файл XLSB
            <input name='file' type='file' accept='.xlsb' required disabled={uploading} />
          </label>
          <label>
            Код загрузки ответственного
            <input name='code' type='password' autoComplete='off' required minLength={32} maxLength={256} disabled={uploading} />
          </label>
          <button type='submit' disabled={uploading}>
            {uploading ? 'Проверяем и загружаем…' : source.dataset ? 'Проверить и заменить данные' : 'Проверить и загрузить'}
          </button>
        </form>
      )}
      {loading && (
        <p className={styles.status} role='status'>
          Сопоставляем эффекты с текущим портфелем…
        </p>
      )}
      {notice && (
        <p className={styles.mini} role='status'>
          {notice}
        </p>
      )}
      {error && (
        <p className={styles.error} role='alert'>
          {error}
        </p>
      )}
      {error && report && <p className={styles.mini}>Показан последний успешно полученный расчёт.</p>}
      <table className={styles.effectsTable}>
        <caption>EBITDA с конверсией, млн ₽</caption>
        <thead>
          <tr>
            <th scope='col'>Метод расчёта</th>
            <th scope='col'>2027</th>
            <th scope='col'>2030</th>
          </tr>
        </thead>
        <tbody>
          {methods.map(([key, title]) => (
            <tr key={key}>
              <th scope='row'>{title}</th>
              {(['2027', '2030'] as const).map((year) => {
                const value = report?.variants[key][year]
                return (
                  <td key={year}>
                    <strong>{effectMoney(value?.amount_million_rub ?? null)}</strong>
                    {value?.status === 'requires_review' && <small>Нужна сверка</small>}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {source?.dataset && (
        <p className={styles.source}>
          Загружено: {updated(source.dataset.uploaded_at)}.
          {report && ` Сопоставлено SAP ID: ${number(report.matched_sap_ids)} из ${number(report.portfolio_sap_ids)}.`}
        </p>
      )}
      {report && (
        <details className={styles.quality}>
          <summary>Состав расчёта и сверка</summary>
          <p>
            Учитываются отраслевые строки файла для SAP ID текущего портфеля. Повторы эпиков не увеличивают сумму. Первый метод использует
            готовую конверсию из файла; второй — исходную EBITDA и коэффициенты Jira: L1–L2 — 0,3; L3–L4 — 0,6; L5–L6 — 1.
          </p>
          {methods.flatMap(([key, title]) =>
            (['2027', '2030'] as const).map((year) => {
              const value = report.variants[key][year]
              return (
                value.status === 'requires_review' && (
                  <p key={`${key}-${year}`}>
                    <b>
                      {title}, {year}:
                    </b>{' '}
                    {Object.entries(value.problems)
                      .filter(([, count]) => count > 0)
                      .map(([problem, count]) => `${problemLabels[problem as keyof EffectValue['problems']]} — ${number(count)}`)
                      .join('; ')}
                    .
                  </p>
                )
              )
            }),
          )}
          <p>
            Прочерк означает неполные данные для итога. Суммы округлены до двух знаков. Jira обновлена: {updated(report.jira_fetched_at)}.
          </p>
        </details>
      )}
    </div>
  )
}
