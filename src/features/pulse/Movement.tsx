import { day, jiraLink, number, updated } from './format'
import styles from './Report.module.css'
import type { ActiveStage, Movement } from './types'

const LABELS: Record<ActiveStage, string> = {
  L1: 'Взято в работу',
  L2: 'Достигли L2',
  L3: 'Достигли L3',
  L4: 'Достигли L4',
  L5: 'Достигли L5',
}
const REASONS: Record<string, string> = {
  history_missing: 'История не получена',
  history_completeness_unknown: 'Не подтверждено полное количество записей',
  history_truncated: 'Получена часть истории',
  issue_fields_invalid: 'Не хватает корректных полей эпика',
  history_entry_invalid: 'Некорректная запись истории',
  history_duplicate_id: 'Повторяются записи истории',
  history_dates_invalid: 'Даты истории требуют проверки',
  status_event_invalid: 'Не удалось прочитать переход статуса',
  status_order_ambiguous: 'Неоднозначный порядок переходов',
  status_chain_broken: 'Разрыв цепочки переходов',
  current_status_mismatch: 'История не совпадает с текущим статусом',
  status_name_inconsistent: 'Названия стадий в истории изменялись и требуют сверки',
}

export function MovementBlock({ data }: { data: Movement }) {
  const review = data.calculation_status === 'requires_history_review'
  return (
    <>
      <p className={styles.intro}>
        Неделя: {day(data.week_start)} — {day(data.week_end)} · {data.time_zone === 'Europe/Moscow' ? 'МСК' : data.time_zone}
      </p>
      {review && (
        <div className={styles.notice} role='status'>
          История требует проверки: не подтверждена полнота или согласованность данных у {number(data.quality.epics_with_history_issues)} из{' '}
          {number(data.source_epics_received)} эпиков. Показатели пока не рассчитаны.
        </div>
      )}
      <div className={styles.moves}>
        {(Object.keys(LABELS) as ActiveStage[]).map((stage) => (
          <div className={styles.move} key={stage}>
            <span>{stage}</span>
            <strong>{number(data.first_reached_by_stage[stage])}</strong>
            <small>{LABELS[stage]}</small>
          </div>
        ))}
      </div>
      <p className={styles.mini}>
        Первое достижение стадии за всю историю эпика. Повторные входы не увеличивают показатель. Единица — ключ эпика, независимо от SAP ID
        и текущей стадии.
      </p>
      {review && (
        <details className={styles.quality}>
          <summary>Проверить историю</summary>
          {Object.entries(data.quality.issues_by_reason).map(([reason, count]) => (
            <div className={styles.qualityRow} key={reason}>
              <strong>
                {REASONS[reason] ?? 'Требуется проверка истории'}: {number(count)}
              </strong>
              <div>
                {(data.quality.examples[reason] ?? []).map((key) => {
                  const href = jiraLink(data.jira_base_url, key)
                  return href ? (
                    <a href={href} target='_blank' rel='noopener noreferrer' key={key}>
                      {key}
                    </a>
                  ) : (
                    <span key={key}>{key}</span>
                  )
                })}
              </div>
            </div>
          ))}
          <p className={styles.mini}>Показаны примеры проблемных эпиков. Их историю нужно сверить в Jira.</p>
        </details>
      )}
      <p className={styles.source}>
        История обновлена: {updated(data.fetched_at, data.time_zone)}. Проверено эпиков: {number(data.verified_epics)} из{' '}
        {number(data.source_epics_received)}.
      </p>
    </>
  )
}
