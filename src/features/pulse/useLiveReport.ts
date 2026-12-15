import { useCallback, useEffect, useRef, useState } from 'react'

import { getDeadlines, getPortfolio, ReportError } from './api'
import { getMovement } from './movementLoad'
import type { Deadlines, Movement, MovementContinuation, MovementProgress, Portfolio } from './types'

export interface Remote<T> {
  stale?: boolean
  updatedAt?: string
  data: T | null
  error: ReportError | null
  loading: boolean
  progress?: MovementProgress
}
const empty = <T>(): Remote<T> => ({ data: null, error: null, loading: true })
const failure = (error: unknown) => (error instanceof ReportError ? error : new ReportError('Не удалось загрузить данные.'))

export function useLiveReport(enabled = true) {
  const [portfolio, setPortfolio] = useState<Remote<Portfolio>>(empty)
  const [deadlines, setDeadlines] = useState<Remote<Deadlines>>(empty)
  const [movement, setMovement] = useState<Remote<Movement>>(empty)
  const version = useRef(0)
  const movementVersion = useRef(0)
  const movementAbort = useRef<AbortController | null>(null)
  const continuation = useRef<MovementContinuation | undefined>(undefined)
  const loadMovement = useCallback((resume: boolean) => {
    movementAbort.current?.abort()
    const controller = new AbortController()
    movementAbort.current = controller
    const current = ++movementVersion.current
    if (!resume) continuation.current = undefined
    setMovement((previous) => ({ ...empty(), data: previous.data, progress: continuation.current?.progress }))
    void getMovement({
      resume: continuation.current,
      signal: controller.signal,
      onProgress: (next) => {
        if (movementVersion.current !== current) return
        continuation.current = next
        setMovement((previous) => ({ ...empty(), data: previous.data, progress: next.progress }))
      },
    }).then(
      (data) => {
        if (movementVersion.current !== current) return
        continuation.current = undefined
        setMovement({ data, loading: false, error: null })
      },
      (error: unknown) => {
        if (movementVersion.current !== current) return
        const detail = failure(error)
        if (
          [
            'MOVEMENT_CURSOR_EXPIRED',
            'MOVEMENT_CURSOR_INVALID',
            'JIRA_PAGINATION_INVALID',
            'API_FORMAT_INVALID',
            'MOVEMENT_LOAD_LIMIT',
          ].includes(detail.code)
        )
          continuation.current = undefined
        setMovement((previous) => ({
          data: previous.data,
          loading: false,
          error: detail,
          stale: true,
          progress: continuation.current?.progress,
        }))
      },
    )
  }, [])
  const retryMovement = useCallback(() => loadMovement(true), [loadMovement])
  const refresh = useCallback(() => {
    const current = ++version.current
    setPortfolio((previous) => ({ ...empty(), data: previous.data }))
    setDeadlines((previous) => ({ ...empty(), data: previous.data }))
    loadMovement(false)
    void getPortfolio().then(
      (data) => {
        if (version.current === current) setPortfolio({ data, loading: false, error: null })
      },
      (error: unknown) => {
        if (version.current === current)
          setPortfolio((previous) => ({ data: previous.data, loading: false, error: failure(error), stale: true }))
      },
    )
    void getDeadlines().then(
      (data) => {
        if (version.current === current) setDeadlines({ data, loading: false, error: null })
      },
      (error: unknown) => {
        if (version.current === current)
          setDeadlines((previous) => ({ data: previous.data, loading: false, error: failure(error), stale: true }))
      },
    )
  }, [loadMovement])
  useEffect(() => {
    if (enabled) refresh()
    return () => {
      version.current++
      movementVersion.current++
      movementAbort.current?.abort()
      continuation.current = undefined
    }
  }, [enabled, refresh])
  return { portfolio, deadlines, movement, refresh, retryMovement, busy: portfolio.loading || deadlines.loading || movement.loading }
}
