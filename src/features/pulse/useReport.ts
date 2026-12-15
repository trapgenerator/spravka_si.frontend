import { useCallback, useEffect, useRef, useState } from 'react'

import { ReportError } from './api'
import type { CachedReport } from './reportCache'
import { getCachedReport } from './reportCache'
import type { Remote } from './useLiveReport'
import { useLiveReport } from './useLiveReport'

export type { Remote } from './useLiveReport'

export function useReport() {
  const [legacy, setLegacy] = useState(false)
  const live = useLiveReport(legacy)
  const [report, setReport] = useState<CachedReport | null>(null)
  const [error, setError] = useState<ReportError | null>(null)
  const [loading, setLoading] = useState(true)
  const abort = useRef<AbortController | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const version = useRef(0)
  const read = useCallback(function readReport(manual = false) {
    abort.current?.abort()
    if (timer.current) clearTimeout(timer.current)
    const controller = new AbortController()
    abort.current = controller
    const current = ++version.current
    setLoading(true)
    void getCachedReport(controller.signal, manual).then(
      (data) => {
        if (current !== version.current) return
        setReport(data)
        setError(null)
        setLoading(false)
        timer.current = setTimeout(() => readReport(), data.refresh.running ? 1500 : 60_000)
      },
      (failure: unknown) => {
        if (current !== version.current) return
        if (failure instanceof ReportError && failure.status === 404) {
          setLegacy(true)
          setLoading(false)
          return
        }
        setError(failure instanceof ReportError ? failure : new ReportError('Не удалось получить готовую справку.'))
        setLoading(false)
        timer.current = setTimeout(() => readReport(), 15_000)
      },
    )
  }, [])
  useEffect(() => {
    if (!legacy) read()
    return () => {
      version.current++
      abort.current?.abort()
      if (timer.current) clearTimeout(timer.current)
    }
  }, [legacy, read])
  const refresh = useCallback(() => {
    if (legacy) live.refresh()
    else read(true)
  }, [legacy, live.refresh, read])
  function section<T>(
    item: { data: T | null; error: { code: string; message: string } | null; stale: boolean; updated_at: string | null } | undefined,
  ): Remote<T> {
    const problem = item?.error
    return {
      data: item?.data ?? null,
      loading: (!report ? loading : !!report.refresh.running) && !error,
      error: error ?? (problem ? new ReportError(problem.message, problem.code) : null),
      stale: !!error || !!problem || item?.stale,
      updatedAt: item?.updated_at ?? undefined,
    }
  }
  return legacy
    ? { ...live, schedule: null }
    : {
        portfolio: section(report?.sections.portfolio),
        deadlines: section(report?.sections.deadlines),
        movement: section(report?.sections.movement),
        refresh,
        retryMovement: refresh,
        busy: loading || (!!report?.refresh.running && !error),
        schedule: report?.schedule ?? null,
      }
}
