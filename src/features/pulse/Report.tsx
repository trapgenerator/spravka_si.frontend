import type { ReactNode } from 'react'

import { day, days, jiraLink, number, updated, word } from './format'
import { MovementBlock } from './Movement'
import styles from './Report.module.css'
import type { ActiveStage, Deadlines, PriorityRisk } from './types'
import { STAGES } from './types'
import type { Remote } from './useReport'
import { useReport } from './useReport'

const CAPTIONS: Record<ActiveStage, string> = {
  L1: 'Паспорт инициативы',
  L2: 'Защита бизнес-кейса',
  L3: 'Готовность к ОПИ',
  L4: 'Проведение ОПИ',
  L5: 'Готовность к рынку',
}

function Section({ index, title, children }: { index: string; title: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h2>
        <span>{index}</span>
        {title}
      </h2>
      {children}
    </section>
  )
}

function RemoteStatus({ state, retry }: { state: Pick<Remote<unknown>, 'loading' | 'error' | 'progress'>; retry: () => void }) {
  if (state.loading)
    return (
      <p className={styles.status} role='status'>
        {state.progress
          ? `История эпиков: ${number(state.progress.loaded_epics)} из ${number(state.progress.total_epics)}. ${state.progress.phase === 'checking_history' ? 'Проверяем полноту истории…' : 'Загружаем следующие страницы…'} Итоги появятся после полной проверки.`
          : 'Загружаем данные Jira…'}
      </p>
    )
  if (!state.error) return null
  return (
    <div className={styles.error} role='alert'>
      <strong>Данные не загрузились</strong>
      <p>{state.error.message}</p>
      {state.progress && (
        <p>
          Получено эпиков: {number(state.progress.loaded_epics)} из {number(state.progress.total_epics)}. Повторный запрос продолжит
          загрузку.
        </p>
      )}
      <button type='button' onClick={retry}>
        Повторить запрос
      </button>
      <details>
        <summary>Подробности ошибки</summary>
        <p>
          Код: <code>{state.error.code}</code>
          {state.error.requestId && (
            <>
              {' '}
              · Запрос: <code>{state.error.requestId}</code>
            </>
          )}
        </p>
      </details>
    </div>
  )
}

function IssueLink({ base, issueKey }: { base: string; issueKey: string }) {
  const href = jiraLink(base, issueKey)
  return href ? (
    <a href={href} target='_blank' rel='noopener noreferrer'>
      {issueKey}
    </a>
  ) : (
    <span>{issueKey}</span>
  )
}

function riskLabel(risk: PriorityRisk) {
  if (risk.kind === 'no_due') return 'Срок не назначен'
  if (risk.kind === 'upcoming') return `Срок ${day(risk.detail.due_date)}`
  return risk.detail.days_overdue === null ? 'Просроченная веха' : `Просрочка ${days(risk.detail.days_overdue)}`
}

function GateCards({ data }: { data: Deadlines }) {
  return (
    <>
      <div className={styles.gates}>
        {(Object.keys(CAPTIONS) as ActiveStage[]).map((stage) => {
          const card = data.final_milestones[stage]
          return (
            <article className={styles.gate} key={stage}>
              <h3>
                {stage} · {CAPTIONS[stage]}
              </h3>
              <div className={styles.gvalue}>{card.percent_on_track === null ? '—' : `${number(card.percent_on_track)}%`}</div>
              <div className={styles.gshare}>
                {card.eligible ? `${number(card.on_track)} из ${number(card.eligible)} без просрочки` : 'Нет вех со сроком'}
              </div>
              <div className={styles.track} aria-hidden='true'>
                <i style={{ width: `${card.percent_on_track ?? 0}%` }} />
              </div>
              <div className={styles.gdetails}>
                <span className={card.overdue ? styles.bad : undefined}>
                  Просрочено: <b>{number(card.overdue)}</b>
                </span>
                <br />
                Без срока: {number(card.no_due)}
              </div>
              {(card.missing_final > 0 || card.duplicate_final > 0 || card.invalid_due > 0) && (
                <div className={styles.gquality}>
                  {card.missing_final > 0 && <div>Нет итоговой: {number(card.missing_final)}</div>}
                  {card.duplicate_final > 0 && <div>Повторы: {number(card.duplicate_final)}</div>}
                  {card.invalid_due > 0 && <div>Ошибки дат: {number(card.invalid_due)}</div>}
                </div>
              )}
            </article>
          )
        })}
      </div>
      <p className={styles.mini}>
        Для каждой стадии учитывается её точная итоговая веха. Закрытая веха со сроком — без текущей просрочки. Пустые сроки, отсутствующие
        и повторяющиеся итоговые вехи исключены из знаменателя.
      </p>
    </>
  )
}

function Quality({ data, invalidSap, duplicateSap }: { data: Deadlines | null; invalidSap?: number; duplicateSap?: number }) {
  const labels: Record<string, string> = {
    missing_final: 'Нет подходящей итоговой вехи',
    duplicate_final: 'Повторы итоговых вех',
    invalid_final_due: 'Некорректный срок итоговой вехи',
    no_milestones: 'У эпика нет проектных вех',
    no_current_stage_milestones: 'Нет вех текущей стадии',
    only_rejected_current_stage: 'Только отклонённые вехи текущей стадии',
    completed_final_current_stage: 'Итоговая веха закрыта, эпик остаётся на текущей стадии',
    l6_open_previous_stage_milestones: 'Старые открытые вехи эпиков L6',
    unknown_stage_milestones: 'Не распознана стадия вехи',
    invalid_due_milestones: 'Некорректные даты',
  }
  return (
    <details className={styles.quality}>
      <summary>Контроль качества данных</summary>
      {invalidSap !== undefined && (
        <p>
          Эпиков без пригодного SAP ID: <b>{number(invalidSap)}</b>. SAP ID у нескольких эпиков: <b>{number(duplicateSap)}</b>.
        </p>
      )}
      {data && (
        <>
          <p>
            Старых открытых вех у L6: <b>{number(data.quality.l6_open_previous_stage_milestones)}</b>. Они не увеличивают активные риски.
          </p>
          {Object.entries(data.quality.examples)
            .filter(([, keys]) => keys.length)
            .map(([kind, keys]) => (
              <div className={styles.qualityRow} key={kind}>
                <strong>{labels[kind] ?? kind}</strong>
                <div>
                  {keys.map((key) => (
                    <IssueLink base={data.jira_base_url} issueKey={key} key={key} />
                  ))}
                </div>
              </div>
            ))}
          <p className={styles.mini}>Приведены примеры для проверки в Jira; длинные списки ограничены backend.</p>
        </>
      )}
    </details>
  )
}

export function Report() {
  const { portfolio, deadlines, movement, busy, refresh, retryMovement } = useReport()
  const p = portfolio.data
  const d = deadlines.data
  const timeZone = d?.time_zone ?? 'Europe/Moscow'
  const summary = p
    ? `В портфеле ${number(p.total_initiatives)} ${word(p.total_initiatives, ['инициатива', 'инициативы', 'инициатив'])} по уникальным SAP ID.`
    : 'Справка по текущему портфелю и срокам инициатив.'
  return (
    <main className={styles.page}>
      <div className={styles.wrap}>
        <div className={styles.actions}>
          <span>Рабочая версия справки</span>
          <div>
            <button type='button' disabled={busy} onClick={refresh}>
              {busy ? 'Обновляем…' : 'Обновить'}
            </button>
            <button type='button' onClick={() => window.print()}>
              Печать
            </button>
          </div>
        </div>
        <article className={styles.sheet}>
          <header className={styles.top}>
            <div>
              <h1>ПУЛЬС ИСУП</h1>
              <p>Еженедельная управленческая справка · Северсталь Инжиниринг</p>
            </div>
            <div className={styles.meta}>
              <strong>{d ? day(d.as_of_date) : updated(p?.fetched_at)}</strong>
              <span>Текущий срез Jira</span>
              <small>{timeZone}</small>
            </div>
          </header>
          <div className={styles.body}>
            <div className={styles.notice}>Портфель, история переходов и сроки — данные Jira. Финансовый источник ожидает подключения.</div>
            <div className={styles.summary} aria-live='polite'>
              <div className={styles.eyebrow}>Главное по текущему срезу</div>
              <strong>{summary}</strong>
              <p>
                {d
                  ? `В L3–L4: ${number(d.risks.overdue_epics)} ${word(d.risks.overdue_epics, ['эпик', 'эпика', 'эпиков'])} с просрочками и ${number(d.risks.no_due_epics)} без сроков активных вех.`
                  : 'Показатели появятся после загрузки соответствующего источника.'}
              </p>
            </div>
            <Section index='01' title='Состояние портфеля'>
              <RemoteStatus state={portfolio} retry={refresh} />
              {p && (
                <>
                  <div className={styles.row}>
                    <div>
                      <strong className={styles.hero}>{number(p.total_initiatives)}</strong>{' '}
                      <span className={styles.heroLabel}>
                        {word(p.total_initiatives, ['инициатива', 'инициативы', 'инициатив'])} в портфеле L1–L6
                      </span>
                    </div>
                    <span className={styles.muted}>
                      {p.weekly_change === null
                        ? 'Динамика пока не рассчитана'
                        : `${p.weekly_change > 0 ? '+' : ''}${number(p.weekly_change)} за неделю`}
                    </span>
                  </div>
                  <div className={styles.pills}>
                    {['НВП', 'Решение'].map((kind) => (
                      <span className={styles.pill} key={kind}>
                        {kind} <b>{number(p.by_type[kind])}</b>
                      </span>
                    ))}
                    {STAGES.map((stage) => (
                      <span className={styles.pill} key={stage}>
                        {stage} <b>{number(p.by_stage[stage])}</b>
                      </span>
                    ))}
                  </div>
                  <p className={styles.mini}>
                    <b>По управлениям:</b>{' '}
                    {Object.entries(p.by_management)
                      .map(([label, value]) => `${label} — ${number(value)}`)
                      .join(' · ') || 'Нет инициатив в выбранном портфеле.'}
                  </p>
                  <p className={styles.mini}>
                    Единица портфеля — уникальный SAP ID. В работе с данными: {number(p.total_epics)}{' '}
                    {word(p.total_epics, ['эпик', 'эпика', 'эпиков'])} L1–L6. Группы по стадиям, типам и управлениям могут пересекаться.
                  </p>
                  <p className={styles.source}>Портфель обновлён: {updated(p.fetched_at, timeZone)}</p>
                </>
              )}
            </Section>
            <Section index='02' title='Движение бизнес-кейсов за неделю'>
              <RemoteStatus state={movement} retry={retryMovement} />
              {movement.data && <MovementBlock data={movement.data} />}
            </Section>
            <Section index='03' title='Эффекты портфеля с конверсией'>
              <div className={styles.moneyGrid}>
                {[2027, 2030].map((year) => (
                  <div className={styles.money} key={year}>
                    <span>{year} · эффект с конверсией</span>
                    <strong>—</strong>
                    <small>Excel map_cv ещё не подключён</small>
                  </div>
                ))}
              </div>
              <p className={styles.mini}>
                Источник — согласованная месячная версия map_cv. Коэффициенты: L0 — 0; L1–L2 — 0,3; L3–L4 — 0,6; L5–L6 — 1,0. Годы
                рассчитываются независимо.
              </p>
            </Section>
            <Section index='04' title='Контроль итоговых вех L1–L5'>
              <RemoteStatus state={deadlines} retry={refresh} />
              {d && (
                <>
                  <p className={styles.intro}>
                    Доля итоговых вех без текущей просрочки среди вех с установленным сроком — по текущей стадии эпика.
                  </p>
                  <GateCards data={d} />
                </>
              )}
            </Section>
            <Section index='05' title='Критичные отклонения и ближайшие сроки'>
              {!d && (
                <p className={styles.mini}>
                  {deadlines.loading ? 'Показатели сроков загружаются.' : 'Показатели недоступны до успешной загрузки сроков.'}
                </p>
              )}
              {d && (
                <>
                  <div className={styles.risks}>
                    {[
                      [d.risks.overdue_epics, 'Эпиков с просрочками L3–L4', d.risks.overdue_milestones],
                      [d.risks.no_due_epics, 'Эпиков L3–L4 без срока', d.risks.no_due_milestones],
                      [d.risks.upcoming_epics, 'Эпиков со сроками ≤7 дней', d.risks.upcoming_milestones],
                    ].map(([value, label, milestones]) => (
                      <div className={styles.risk} key={String(label)}>
                        <strong>{number(value as number)}</strong>
                        <span>{label}</span>
                        <small>
                          {number(milestones as number)} {word(milestones as number, ['веха', 'вехи', 'вех'])}
                        </small>
                      </div>
                    ))}
                  </div>
                  <p className={styles.mini}>
                    <b>Просроченные вехи по стадиям:</b>{' '}
                    {STAGES.map((stage) => `${stage} — ${number(d.risks.overdue_milestones_by_stage[stage])}`).join(' · ')}. Эпики и вехи
                    считаются отдельно.
                  </p>
                  {d.priority_risks.length ? (
                    d.priority_risks.map((risk) => (
                      <article className={styles.issue} key={risk.detail.epic_key}>
                        <div className={styles.issueMeta}>
                          {risk.detail.epic_stage} · {riskLabel(risk)} ·{' '}
                          <IssueLink base={d.jira_base_url} issueKey={risk.detail.epic_key} />
                        </div>
                        <h3>{risk.detail.epic_summary}</h3>
                        <p>
                          {risk.detail.managements.join(' · ')} · Исполнитель эпика: {risk.detail.epic_assignee ?? 'не назначен'}
                        </p>
                        <p>
                          Веха <IssueLink base={d.jira_base_url} issueKey={risk.detail.milestone_key} /> ·{' '}
                          {risk.detail.due_date ? `срок ${day(risk.detail.due_date)}` : 'срок не назначен'}
                        </p>
                      </article>
                    ))
                  ) : (
                    <p className={styles.empty}>По открытым вехам текущих L3–L4 приоритетных рисков не найдено.</p>
                  )}
                  <p className={styles.source}>
                    Сроки обновлены: {updated(d.fetched_at, timeZone)}. Дата сравнения: {day(d.as_of_date)}.
                  </p>
                </>
              )}
              {(p || d) && (
                <Quality data={d} invalidSap={p?.quality.epics_without_valid_sap_id} duplicateSap={p?.quality.duplicate_sap_ids} />
              )}
            </Section>
            <Section index='06' title='Вопросы на оперативку'>
              {d?.priority_risks.length ? (
                <ol className={styles.questions}>
                  {d.priority_risks.map((risk) => (
                    <li key={risk.detail.epic_key}>
                      <strong>
                        {risk.detail.epic_stage} · <IssueLink base={d.jira_base_url} issueKey={risk.detail.epic_key} />.
                      </strong>{' '}
                      {risk.kind === 'no_due'
                        ? 'Какую контрольную дату следует назначить активной вехе?'
                        : risk.kind === 'upcoming'
                          ? `Нужна ли помощь для выполнения вехи к ${day(risk.detail.due_date)}?`
                          : 'Какой план завершения просроченной вехи и какая актуальная контрольная дата?'}
                      <small>{risk.detail.epic_summary}</small>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className={styles.mini}>
                  {d ? 'Приоритетных отклонений для формирования вопросов нет.' : 'Вопросы появятся после загрузки фактических рисков.'}
                </p>
              )}
              <p className={styles.mini}>Вопросы составлены по текущим отклонениям. Причины задержек без подтверждения не приписываются.</p>
            </Section>
            <footer className={styles.bottom}>
              Источники: Jira — портфель, история переходов, проектные вехи и сроки. SAP ID и Epic key — разные единицы счёта. Разница
              размера портфеля к прошлой неделе и финансовые эффекты появятся после подключения соответствующих источников. Историческая
              своевременность, TTM и рейтинг дисциплины не рассчитываются.
            </footer>
          </div>
        </article>
      </div>
    </main>
  )
}
