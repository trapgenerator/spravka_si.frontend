import type { Deadlines, Movement, Portfolio } from '../types'

export const movement: Movement = {
  source: 'jira',
  is_demo: false,
  history_source: 'jira_rest_changelog',
  calculation_status: 'calculated',
  unit: 'epic_key',
  week_start: '2026-11-30',
  week_end: '2026-12-06',
  week_end_exclusive: '2026-12-07',
  time_zone: 'Europe/Moscow',
  jira_base_url: 'https://jira.severstal.com',
  fetched_at: '2026-12-07T06:00:00Z',
  source_epics_received: 20,
  verified_epics: 20,
  first_reached_by_stage: { L1: 1, L2: 2, L3: 0, L4: 3, L5: 0 },
  quality: { epics_with_history_issues: 0, issues_by_reason: {}, examples: {} },
}

export const portfolio: Portfolio = {
  source: 'jira',
  is_demo: false,
  fetched_at: '2026-12-02T20:57:42Z',
  total_initiatives: 345,
  total_epics: 384,
  by_stage: { L1: 8, L2: 63, L3: 49, L4: 61, L5: 57, L6: 110 },
  by_type: { НВП: 222, Решение: 124 },
  by_management: { Строительство: 106, Машиностроение: 140, Энергетика: 79 },
  weekly_change: null,
  quality: { epics_without_valid_sap_id: 5, duplicate_sap_ids: 25 },
}

const card = (eligible: number, on_track: number, percent: number | null) => ({
  total_epics: eligible,
  eligible,
  on_track,
  overdue: eligible - on_track,
  no_due: 0,
  missing_final: 0,
  duplicate_final: 0,
  invalid_due: 0,
  percent_on_track: percent,
})

export const deadlines: Deadlines = {
  source: 'jira',
  is_demo: false,
  as_of_date: '2026-12-02',
  time_zone: 'Europe/Moscow',
  jira_base_url: 'https://jira.severstal.com',
  fetched_at: '2026-12-02T20:57:42Z',
  final_milestones: { L1: card(8, 8, 100), L2: card(60, 51, 85), L3: card(45, 40, 89), L4: card(61, 56, 92), L5: card(56, 55, 98) },
  risks: {
    overdue_epics: 10,
    overdue_milestones: 11,
    no_due_epics: 3,
    no_due_milestones: 9,
    upcoming_epics: 0,
    upcoming_milestones: 0,
    overdue_milestones_by_stage: { L1: 0, L2: 9, L3: 6, L4: 5, L5: 1, L6: 0 },
  },
  priority_risks: [
    {
      kind: 'overdue',
      detail: {
        epic_key: 'MAVTO-90001',
        epic_stage: 'L4',
        epic_summary: 'Тестовая инициатива для проверки интерфейса',
        epic_assignee: null,
        managements: ['Строительство'],
        milestone_key: 'MAVTO-90002',
        milestone_summary: 'L4. Тестовая итоговая веха',
        due_date: '2026-11-30',
        days_overdue: 2,
        days_until_due: -2,
      },
    },
  ],
  quality: {
    milestones_invalid_due: 0,
    milestones_unknown_stage: 1,
    l6_open_previous_stage_milestones: 29,
    epics_with_closed_final_current_stage: 11,
    examples: { missing_final: ['MAVTO-90003'] },
  },
}

export function reply(data: unknown, status = 200) {
  return new Response(JSON.stringify({ request_id: 'test-request', data }), { status, headers: { 'Content-Type': 'application/json' } })
}

export function movementReady(result: unknown = movement, total = movement.source_epics_received) {
  return reply({
    scope: 'full_registry',
    source: 'jira',
    is_demo: false,
    status: 'ready',
    progress: { loaded_epics: total, total_epics: total, phase: 'complete' },
    cursor: null,
    result,
  })
}

export function movementLoading(cursor = 'synthetic-continuation', loaded = 10, total = 20, phase = 'reading_history') {
  return reply(
    {
      scope: 'full_registry',
      source: 'jira',
      is_demo: false,
      status: 'loading',
      progress: { loaded_epics: loaded, total_epics: total, phase },
      cursor,
      result: null,
    },
    202,
  )
}

export function cachedReport(running = false) {
  return {
    scope: 'director_report',
    source: 'jira',
    is_demo: false,
    refresh: {
      running,
      generation: 'synthetic-generation',
      started_at: '2026-12-15T04:30:00Z',
      finished_at: running ? null : '2026-12-15T04:32:00Z',
    },
    schedule: { time: '07:30', time_zone: 'Europe/Moscow', next_refresh_at: '2026-12-16T07:30:00+03:00' },
    sections: {
      portfolio: { data: portfolio, error: null, updated_at: portfolio.fetched_at, stale: false },
      deadlines: { data: deadlines, error: null, updated_at: deadlines.fetched_at, stale: false },
      movement: { data: movement, error: null, updated_at: movement.fetched_at, stale: false },
    },
  }
}
