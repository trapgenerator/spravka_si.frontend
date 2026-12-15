import type { ReactNode } from 'react'

import { day, days, jiraLink, number, updated, word } from './format'
import { MovementBlock } from './Movement'
import { PortfolioBlock } from './Portfolio'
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

function RemoteStatus({
  state,
  retry,
}: {
  state: Pick<Remote<unknown>, 'data' | 'loading' | 'error' | 'progress' | 'stale' | 'updatedAt'>
  retry: () => void
}) {
  if (state.loading)
    return (
      <p className={styles.status} role='status'>
        {state.data
          ? 'Обновляем в фоне. Пока показаны предыдущие данные.'
          : state.progress
            ? `История эпиков: ${number(state.progress.loaded_epics)} из ${number(state.progress.total_epics)}. ${state.progress.phase === 'checking_history' ? 'Проверяем полноту истории…' : 'Загружаем следующие страницы…'} Итоги появятся после полной проверки.`
            : 'Загружаем данные Jira…'}
      </p>
    )
  if (!state.error)
    return state.updatedAt ? (
      <p className={state.stale ? styles.notice : styles.source}>
        Данные на {updated(state.updatedAt)} МСК.{state.stale && ' Ожидается обновление.'}
      </p>
    ) : null
  return (
    <div className={styles.error} role='alert'>
      <strong>{state.data ? 'Не удалось обновить данные' : 'Данные не загрузились'}</strong>
      <p>{state.error.message}</p>
      {state.data != null && <p>Показаны предыдущие данные{state.updatedAt ? ` на ${updated(state.updatedAt)} МСК` : ''}.</p>}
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
                  Просрочена итоговая веха: <b>{number(card.overdue)}</b>
                </span>
                <br />
                Без срока: {number(card.no_due)}
              </div>
            </article>
          )
        })}
      </div>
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
  const { portfolio, deadlines, movement, busy, refresh, retryMovement, schedule } = useReport()
  const p = portfolio.data
  const d = deadlines.data
  const timeZone = d?.time_zone ?? 'Europe/Moscow'
  return (
    <main className={styles.page}>
      <div className={styles.wrap}>
        <div className={styles.actions}>
          <span>{schedule ? 'Обновление каждый день в 07:30 МСК' : 'Рабочая версия справки'}</span>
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
              <p>Управленческая справка · Северсталь Инжиниринг</p>
            </div>
            <div className={styles.meta}>
              <strong>{d ? day(d.as_of_date) : updated(p?.fetched_at)}</strong>
              <span>Текущий срез Jira</span>
            </div>
          </header>
          <div className={styles.body}>
            <Section index='01' title='Состояние портфеля'>
              <RemoteStatus state={portfolio} retry={refresh} />
              {p && <PortfolioBlock data={p} />}
            </Section>
            <Section index='02' title='Движение бизнес-кейсов за неделю'>
              <RemoteStatus state={movement} retry={retryMovement} />
              {movement.data && <MovementBlock data={movement.data} />}
            </Section>
            <Section index='04' title='Контроль итоговых вех L1–L5'>
              <RemoteStatus state={deadlines} retry={refresh} />
              {d && (
                <>
                  <p className={styles.intro}>
                    Доля итоговых вех без текущей просрочки среди вех с установленным сроком — по текущей стадии эпика. Каждый эпик
                    учитывается один раз по своей итоговой вехе.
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
                  <p className={styles.intro}>
                    Все открытые вехи текущей стадии эпиков L3–L4, включая промежуточные. Один эпик может иметь несколько просроченных вех.
                  </p>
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
                  {d.risks.overdue_final_epics !== undefined && (
                    <p className={styles.notice}>
                      <b>Сверка с блоком 4:</b> эпиков L3–L4 с просроченной итоговой вехой — {number(d.risks.overdue_final_epics)}; только с
                      другими просроченными вехами — {number(d.risks.overdue_other_only_epics)}.
                      {d.risks.overdue_final_not_in_risks_epics
                        ? ` У ${number(d.risks.overdue_final_not_in_risks_epics)} эпиков итоговая веха не попала в охват текущей стадии — нужна проверка в Jira.`
                        : ''}
                      {d.risks.overdue_epics_by_stage &&
                        ` Всего эпиков с просрочками: L3 — ${number(d.risks.overdue_epics_by_stage.L3)}, L4 — ${number(d.risks.overdue_epics_by_stage.L4)}.`}
                    </p>
                  )}
                  <p className={styles.mini}>
                    <b>Просроченные вехи по стадиям:</b>{' '}
                    {STAGES.map((stage) => `${stage} — ${number(d.risks.overdue_milestones_by_stage[stage])}`).join(' · ')}. Эпики и вехи
                    считаются отдельно.
                  </p>
                  <h3 className={styles.groupTitle}>Приоритетные эпики · до 5</h3>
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
                          <b>Веха: {risk.detail.milestone_summary}</b> ·{' '}
                          <IssueLink base={d.jira_base_url} issueKey={risk.detail.milestone_key} /> ·{' '}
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
                        {risk.detail.epic_stage} · {risk.detail.epic_summary} ·{' '}
                        <IssueLink base={d.jira_base_url} issueKey={risk.detail.epic_key} />.
                      </strong>{' '}
                      {risk.kind === 'no_due'
                        ? 'Какую контрольную дату следует назначить активной вехе?'
                        : risk.kind === 'upcoming'
                          ? `Нужна ли помощь для выполнения вехи к ${day(risk.detail.due_date)}?`
                          : 'Какой план завершения просроченной вехи и какая актуальная контрольная дата?'}
                      <small>
                        Веха: {risk.detail.milestone_summary} · <IssueLink base={d.jira_base_url} issueKey={risk.detail.milestone_key} />
                      </small>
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
              размера портфеля к прошлой неделе появится после подключения недельных снимков. Историческая своевременность, TTM и рейтинг
              дисциплины не рассчитываются.
            </footer>
          </div>
        </article>
      </div>
    </main>
  )
}
