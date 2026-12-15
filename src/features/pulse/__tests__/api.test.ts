import { decodeDeadlines, decodeMovement, decodePortfolio, getPortfolio } from '../api'
import { day, jiraLink, word } from '../format'
import { deadlines, movement, portfolio, reply } from './fixtures'

afterEach(() => {
  vi.unstubAllGlobals()
})

test('recognizes real data and refuses demo or malformed answers', () => {
  expect(decodePortfolio(portfolio).total_initiatives).toBe(345)
  expect(decodeDeadlines(deadlines).final_milestones.L3.percent_on_track).toBe(89)
  expect(() => decodePortfolio({ ...portfolio, source: 'demo', is_demo: true })).toThrow()
  expect(() => decodePortfolio({ ...portfolio, total_initiatives: -1 })).toThrow()
  expect(() => decodeDeadlines({ ...deadlines, risks: {} })).toThrow()
})

test('deduplicates simultaneous reads and never sends a Jira credential', async () => {
  const fetcher = vi.fn().mockResolvedValue(reply(portfolio))
  vi.stubGlobal('fetch', fetcher)
  const [first, second] = await Promise.all([getPortfolio(), getPortfolio()])
  expect(first).toEqual(second)
  expect(fetcher).toHaveBeenCalledTimes(1)
  const [url, options] = fetcher.mock.calls[0]
  expect(url).toContain('/api/v1/portfolio')
  expect(options.credentials).toBe('omit')
  expect(options.headers).toEqual({ Accept: 'application/json' })
})

test('keeps safe backend errors instead of replacing metrics with zero', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ request_id: 'r1', error: { code: 'JIRA_TIMEOUT', message: 'Jira не ответила' } }), {
        status: 504,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  )
  await expect(getPortfolio()).rejects.toMatchObject({ code: 'JIRA_TIMEOUT', requestId: 'r1' })
})

test('formats dates without timezone shifts or normalization of invalid dates', () => {
  expect(day('2026-12-02')).toBe('02.12.2026')
  expect(day('2026-02-30')).toBe('—')
  expect(day(null)).toBe('—')
  expect(word(11, ['эпик', 'эпика', 'эпиков'])).toBe('эпиков')
  expect(word(21, ['эпик', 'эпика', 'эпиков'])).toBe('эпик')
})

test('builds only HTTPS Jira links with actual issue keys', () => {
  expect(jiraLink('https://jira.severstal.com', 'MAVTO-90001')).toBe('https://jira.severstal.com/browse/MAVTO-90001')
  expect(jiraLink('javascript:alert(1)', 'MAVTO-1')).toBeUndefined()
  expect(jiraLink('https://jira.severstal.com', '../other')).toBeUndefined()
})

test('movement accepts calculated zeroes but refuses ambiguous or partial totals', () => {
  expect(decodeMovement(movement).first_reached_by_stage.L3).toBe(0)
  expect(() => decodeMovement({ ...movement, first_reached_by_stage: { L1: 1 } })).toThrow()
  expect(() => decodeMovement({ ...movement, calculation_status: 'requires_history_review' })).toThrow()
  expect(() => decodeMovement({ ...movement, source: 'demo', is_demo: true })).toThrow()
})

test('deadline reconciliation rejects mismatching units and totals', () => {
  const data = structuredClone(deadlines)
  data.risks = {
    ...data.risks,
    overdue_final_epics: 10,
    overdue_other_only_epics: 0,
    overdue_final_not_in_risks_epics: 0,
    overdue_epics_by_stage: { L3: 5, L4: 5 },
  }
  expect(decodeDeadlines(data).risks.overdue_final_epics).toBe(10)
  expect(() => decodeDeadlines({ ...data, risks: { ...data.risks, overdue_final_epics: 9 } })).toThrow()
  expect(() => decodeDeadlines({ ...data, risks: { ...data.risks, overdue_other_only_epics: 1 } })).toThrow()
  expect(() => decodeDeadlines({ ...data, risks: { ...data.risks, overdue_epics_by_stage: { L3: 10, L4: 0 } } })).toThrow()
})
