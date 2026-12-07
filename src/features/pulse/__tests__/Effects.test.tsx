import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

import { effectMoney, EffectsBlock } from '../Effects'
import { decodeEffectsReport, decodeEffectsSource } from '../effectsApi'
import { effectsReport, effectsSource, effectsUnavailable } from './effectsFixtures'
import { reply } from './fixtures'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('disables upload without persistent storage and shows both methods without invented totals', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(effectsUnavailable)))
  render(<EffectsBlock refreshKey={0} />)
  expect(await screen.findByText(/Общее хранилище ещё не подключено/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Загрузить данные эффектов' })).toBeDisabled()
  expect(screen.getAllByText('—')).toHaveLength(4)
  expect(screen.getByText('По текущим стадиям Jira')).toBeInTheDocument()
})

test('upload replaces the source, clears the credential and recalculates both methods', async () => {
  const next = structuredClone(effectsSource)
  next.dataset!.revision = '22222222-2222-4222-8222-222222222222'
  next.dataset!.period = '2027-01'
  let uploaded = false
  const fetcher = vi.fn().mockImplementation((url: string) => {
    if (url.includes('/effects/upload?')) {
      uploaded = true
      return Promise.resolve(reply(next))
    }
    if (url.endsWith('/effects/report'))
      return Promise.resolve(reply({ ...effectsReport, dataset: uploaded ? next.dataset : effectsSource.dataset }))
    return Promise.resolve(reply(effectsSource))
  })
  vi.stubGlobal('fetch', fetcher)
  render(<EffectsBlock refreshKey={0} />)
  expect(await screen.findByText('12,50')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Загрузить данные эффектов' }))
  const code = screen.getByLabelText('Код загрузки ответственного')
  const token = 'synthetic-only-credential-0000000000'
  fireEvent.change(code, { target: { value: token } })
  fireEvent.change(screen.getByLabelText('Месяц отчёта'), { target: { value: '2027-01' } })
  fireEvent.change(screen.getByLabelText('Файл XLSB'), { target: { files: [new File(['synthetic'], 'report.xlsb')] } })
  fireEvent.submit(code.closest('form')!)
  expect(code).toHaveValue('')
  expect(await screen.findByText('Отчёт за 01.2027')).toBeInTheDocument()
  expect(await screen.findByText(/Общий набор заменён/)).toBeInTheDocument()
  await waitFor(() => expect(screen.getByText('12,50')).toBeInTheDocument())
  const call = fetcher.mock.calls.find(([url]) => url.includes('/effects/upload?'))!
  expect(call[0]).toContain(`revision=${effectsSource.dataset!.revision}`)
  expect(call[1].method).toBe('POST')
  expect(call[1].headers.Authorization).toBe(`Bearer ${token}`)
  expect(call[1].credentials).toBe('omit')
  expect(localStorage.length).toBe(0)
  expect(sessionStorage.length).toBe(0)
})

test('invalid replacement leaves the previous report visible', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((url: string) => {
      if (url.includes('/effects/upload?'))
        return Promise.resolve(
          new Response(JSON.stringify({ error: { code: 'EFFECTS_TEMPLATE_INVALID', message: 'Неподходящий шаблон.' } }), {
            status: 422,
            headers: { 'content-type': 'application/json' },
          }),
        )
      return Promise.resolve(reply(url.endsWith('/effects/report') ? effectsReport : effectsSource))
    }),
  )
  render(<EffectsBlock refreshKey={0} />)
  await screen.findByText('12,50')
  fireEvent.click(screen.getByRole('button', { name: 'Загрузить данные эффектов' }))
  fireEvent.change(screen.getByLabelText('Код загрузки ответственного'), { target: { value: 'synthetic-only-credential-0000000000' } })
  fireEvent.change(screen.getByLabelText('Файл XLSB'), { target: { files: [new File(['synthetic'], 'report.xlsb')] } })
  fireEvent.submit(screen.getByLabelText('Файл XLSB').closest('form')!)
  expect(await screen.findByRole('alert')).toHaveTextContent('Неподходящий шаблон.')
  expect(screen.getByText('12,50')).toBeInTheDocument()
  expect(screen.getByText('Отчёт за 12.2026')).toBeInTheDocument()
})

test('a concurrent source change cannot mix labels with another revision', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockImplementation((url: string) =>
        Promise.resolve(
          reply(
            url.endsWith('/effects/report')
              ? { ...effectsReport, dataset: { ...effectsReport.dataset, revision: '22222222-2222-4222-8222-222222222222' } }
              : effectsSource,
          ),
        ),
      ),
  )
  render(<EffectsBlock refreshKey={0} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Общий файл изменился')
  expect(screen.queryByText('12,50')).not.toBeInTheDocument()
})

test('a report refresh during upload does not invalidate its result; unmount aborts a pending upload', async () => {
  let resolveUpload: ((response: Response) => void) | undefined
  let uploadSignal: AbortSignal | undefined
  const fetcher = vi.fn().mockImplementation((url: string, options: RequestInit) => {
    if (url.includes('/effects/upload?')) {
      uploadSignal = options.signal as AbortSignal
      return new Promise<Response>((resolve) => {
        resolveUpload = resolve
      })
    }
    return Promise.resolve(reply(url.endsWith('/effects/report') ? effectsReport : effectsSource))
  })
  vi.stubGlobal('fetch', fetcher)
  const view = render(<EffectsBlock refreshKey={0} />)
  await screen.findByText('12,50')
  async function beginUpload() {
    fireEvent.click(screen.getByRole('button', { name: 'Загрузить данные эффектов' }))
    fireEvent.change(screen.getByLabelText('Код загрузки ответственного'), { target: { value: 'synthetic-only-credential-0000000000' } })
    fireEvent.change(screen.getByLabelText('Файл XLSB'), { target: { files: [new File(['synthetic'], 'report.xlsb')] } })
    fireEvent.submit(screen.getByLabelText('Файл XLSB').closest('form')!)
    await waitFor(() => expect(resolveUpload).toBeDefined())
  }
  await beginUpload()
  view.rerender(<EffectsBlock refreshKey={1} />)
  expect(uploadSignal?.aborted).toBe(false)
  resolveUpload!(reply(effectsSource))
  await screen.findByText(/Общий набор заменён/)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Загрузить данные эффектов' })).toBeEnabled())
  await beginUpload()
  view.unmount()
  expect(uploadSignal?.aborted).toBe(true)
})

test('rejects inconsistent totals and formats decimal strings without float arithmetic', () => {
  expect(effectMoney('1234567890123456.789')).toBe('1\u00a0234\u00a0567\u00a0890\u00a0123\u00a0456,79')
  expect(effectMoney('-0.005')).toBe('−0,01')
  expect(effectMoney('0.0001')).toBe('≈ 0,00')
  expect(effectMoney(null)).toBe('—')
  expect(() => decodeEffectsSource({ ...effectsUnavailable, upload_available: true })).toThrow()
  const invalid = structuredClone(effectsReport)
  invalid.variants.file_conversion['2027'].problems.rows_without_amount = 1
  expect(() => decodeEffectsReport(invalid)).toThrow()
  expect(() => decodeEffectsReport({ ...effectsReport, is_demo: true })).toThrow()
  expect(() => decodeEffectsReport({ ...effectsReport, unit: 'rub' })).toThrow()
})
