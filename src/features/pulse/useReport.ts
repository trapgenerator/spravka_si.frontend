import { useCallback, useEffect, useRef, useState } from 'react'

import { getDeadlines, getPortfolio, ReportError } from './api'
import type { Deadlines, Portfolio } from './types'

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
  const version = useRef(0)
  const refresh = useCallback(() => {
    const current = ++version.current
    setPortfolio(empty())
    setDeadlines(empty())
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
  }, [])
  useEffect(() => {
    refresh()
    return () => {
      version.current++
    }
  }, [refresh])
  return { portfolio, deadlines, refresh, busy: portfolio.loading || deadlines.loading }
}
