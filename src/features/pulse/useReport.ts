import { useCallback, useEffect, useRef, useState } from 'react'

import { getDeadlines, getMovement, getPortfolio, ReportError } from './api'
import type { Deadlines, Movement, Portfolio } from './types'

export interface Remote<T> {
  data: T | null
  error: ReportError | null
  loading: boolean
}
const empty = <T>(): Remote<T> => ({ data: null, error: null, loading: true })
const failure = (error: unknown) => (error instanceof ReportError ? error : new ReportError('Не удалось загрузить данные.'))

export function useReport() {
  const [portfolio, setPortfolio] = useState<Remote<Portfolio>>(empty)
  const [deadlines, setDeadlines] = useState<Remote<Deadlines>>(empty)
  const [movement, setMovement] = useState<Remote<Movement>>(empty)
  const version = useRef(0)
  const refresh = useCallback(() => {
    const current = ++version.current
    setPortfolio(empty())
    setDeadlines(empty())
    setMovement(empty())
    void getPortfolio().then(
      (data) => {
        if (version.current === current) setPortfolio({ data, loading: false, error: null })
      },
      (error: unknown) => {
        if (version.current === current) setPortfolio({ data: null, loading: false, error: failure(error) })
      },
    )
    void getDeadlines().then(
      (data) => {
        if (version.current === current) setDeadlines({ data, loading: false, error: null })
      },
      (error: unknown) => {
        if (version.current === current) setDeadlines({ data: null, loading: false, error: failure(error) })
      },
    )
    void getMovement().then(
      (data) => {
        if (version.current === current) setMovement({ data, loading: false, error: null })
      },
      (error: unknown) => {
        if (version.current === current) setMovement({ data: null, loading: false, error: failure(error) })
      },
    )
  }, [])
  useEffect(() => {
    refresh()
    return () => {
      version.current++
    }
  }, [refresh])
  return { portfolio, deadlines, movement, refresh, busy: portfolio.loading || deadlines.loading || movement.loading }
}
