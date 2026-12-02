export const STAGES = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6'] as const
export type Stage = (typeof STAGES)[number]
export type ActiveStage = Exclude<Stage, 'L6'>

export interface Portfolio {
  source: 'jira'
  is_demo: false
  fetched_at: string
  total_initiatives: number
  total_epics: number
  by_stage: Record<Stage, number>
  by_type: Record<string, number>
  by_management: Record<string, number>
  weekly_change: number | null
  quality: { epics_without_valid_sap_id: number; duplicate_sap_ids: number }
}

export interface FinalCard {
  total_epics: number
  eligible: number
  on_track: number
  overdue: number
  no_due: number
  missing_final: number
  duplicate_final: number
  invalid_due: number
  percent_on_track: number | null
}

export interface RiskDetail {
  epic_key: string
  epic_stage: string
  epic_summary: string
  epic_assignee: string | null
  managements: string[]
  milestone_key: string
  milestone_summary: string
  due_date: string | null
  days_overdue: number | null
  days_until_due: number | null
}

export interface PriorityRisk {
  kind: 'overdue' | 'no_due' | 'upcoming'
  detail: RiskDetail
}

export interface Deadlines {
  source: 'jira'
  is_demo: false
  as_of_date: string
  time_zone: string
  jira_base_url: string
  fetched_at: string
  final_milestones: Record<ActiveStage, FinalCard>
  risks: {
    overdue_epics: number
    overdue_milestones: number
    no_due_epics: number
    no_due_milestones: number
    upcoming_epics: number
    upcoming_milestones: number
    overdue_milestones_by_stage: Record<Stage, number>
  }
  priority_risks: PriorityRisk[]
  quality: {
    milestones_invalid_due: number
    milestones_unknown_stage: number
    l6_open_previous_stage_milestones: number
    epics_with_closed_final_current_stage: number
    examples: Record<string, string[]>
  }
}
