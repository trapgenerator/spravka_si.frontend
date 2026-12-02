const integer = new Intl.NumberFormat('ru-RU')
export const number = (value: number | null | undefined) => (value == null ? '—' : integer.format(value))
export const word = (value: number, forms: readonly [string, string, string]) => {
  const category = new Intl.PluralRules('ru-RU').select(value)
  return forms[category === 'one' ? 0 : category === 'few' ? 1 : 2]
}
export const days = (value: number) => `${number(value)} ${word(value, ['день', 'дня', 'дней'])}`

export function day(value?: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '—'
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value
    ? '—'
    : new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(date)
}

export function updated(value?: string, timeZone = 'Europe/Moscow') {
  if (!value) return '—'
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
    }).format(new Date(value))
  } catch {
    return '—'
  }
}

export function jiraLink(base: string, key: string): string | undefined {
  try {
    const url = new URL(base)
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !/^[A-Z][A-Z0-9_]*-[1-9]\d*$/.test(key))
      return undefined
    return `${base.replace(/\/$/, '')}/browse/${key}`
  } catch {
    return undefined
  }
}
