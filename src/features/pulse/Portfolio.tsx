import { number, word } from './format'
import styles from './Report.module.css'
import type { Portfolio } from './types'
import { STAGES } from './types'

export function PortfolioBlock({ data }: { data: Portfolio }) {
  const managements = Object.entries(data.by_management).filter(
    ([name]) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru-RU') !== 'перспективный инжиниринг',
  )
  return (
    <>
      <div className={styles.portfolioOverview}>
        <div className={styles.portfolioTotal}>
          <strong>{number(data.total_initiatives)}</strong>
          <span>{word(data.total_initiatives, ['инициатива', 'инициативы', 'инициатив'])} в портфеле</span>
          <small>Стадии L1–L6</small>
        </div>
        <div className={styles.portfolioKinds}>
          <h3 className={styles.groupTitle}>По типам</h3>
          <dl>
            {['НВП', 'Решение'].map((kind) => (
              <div key={kind}>
                <dt>{kind}</dt>
                <dd>{number(data.by_type[kind])}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      {data.weekly_change !== null && (
        <p className={styles.portfolioChange}>
          {data.weekly_change > 0 ? '+' : ''}
          {number(data.weekly_change)} за неделю
        </p>
      )}
      <div className={styles.portfolioGroup}>
        <h3 className={styles.groupTitle}>По стадиям</h3>
        <dl className={styles.portfolioStages}>
          {STAGES.map((stage) => (
            <div key={stage}>
              <dt>{stage}</dt>
              <dd>{number(data.by_stage[stage])}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className={styles.portfolioGroup}>
        <h3 className={styles.groupTitle}>По управлениям</h3>
        {managements.length ? (
          <dl className={styles.managements}>
            {managements.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{number(value)}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className={styles.empty}>Нет инициатив в выбранном портфеле.</p>
        )}
      </div>
    </>
  )
}
