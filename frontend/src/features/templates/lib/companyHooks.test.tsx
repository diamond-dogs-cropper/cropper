import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { makeLogo, makeRecipient, makeTemplate } from '../../../test/factories'
import { apiError, deferred, json, mockApi, noContent } from '../../../test/http'
import type { Recipient } from '../model/templates.types'
import { upsertRecipients, useCompanyData, type CompanyData } from './useCompanyData'
import { useCompanyOperations } from './useCompanyOperations'

const template = makeTemplate({ id: 't' })
const logo = makeLogo({ id: 'l1' })

function renderOperations(data: CompanyData, confirm = vi.fn(() => Promise.resolve(true))) {
  const state = { data }
  const update = vi.fn((change: (current: CompanyData) => CompanyData) => {
    state.data = change(state.data)
  })
  const hook = renderHook(() => useCompanyOperations(template, update, confirm))
  return { confirm, hook, state }
}

describe('useCompanyData', () => {
  it('загружает логотипы и компании и обновляет их', async () => {
    const recipient = makeRecipient()
    mockApi()
      .on('GET', '/api/templates/t/logos', json([logo]))
      .on('GET', '/api/templates/t/recipients', json([recipient]))
    const { result } = renderHook(() => useCompanyData('t'))

    await waitFor(() => { expect(result.current[0]).toEqual({ id: 't', logos: [logo], recipients: [recipient] }) })
    act(() => { result.current[1](data => ({ ...data, logos: [] })) })

    expect(result.current[0]).toMatchObject({ logos: [] })
  })

  it('показывает ошибку и не обновляет её', async () => {
    mockApi()
      .on('GET', '/api/templates/t/logos', apiError(500, 'Сервер упал'))
      .on('GET', '/api/templates/t/recipients', json([]))
    const { result } = renderHook(() => useCompanyData('t'))

    await waitFor(() => { expect(result.current[0]).toEqual({ id: 't', message: 'Сервер упал' }) })
    act(() => { result.current[1](data => ({ ...data, logos: [] })) })

    expect(result.current[0]).toEqual({ id: 't', message: 'Сервер упал' })
  })

  it('не показывает данные прежнего шаблона и игнорирует поздние ответы', async () => {
    const releaseOld = deferred()
    mockApi()
      .on('GET', '/api/templates/old/logos', () => releaseOld.promise)
      .on('GET', '/api/templates/old/recipients', json([]))
      .on('GET', '/api/templates/new/logos', json([]))
      .on('GET', '/api/templates/new/recipients', apiError(404, 'Нет'))
    const { rerender, result } = renderHook(({ id }) => useCompanyData(id), { initialProps: { id: 'old' } })

    rerender({ id: 'new' })
    expect(result.current[0]).toBeNull()
    await waitFor(() => { expect(result.current[0]).toEqual({ id: 'new', message: 'Нет' }) })
    await act(() => releaseOld.settle(json([logo])))

    expect(result.current[0]).toEqual({ id: 'new', message: 'Нет' })
  })

  it('игнорирует позднюю ошибку прежнего шаблона', async () => {
    const failOld = deferred()
    mockApi()
      .on('GET', '/api/templates/old/logos', () => failOld.promise)
      .on('GET', '/api/templates/old/recipients', json([]))
      .on('GET', '/api/templates/new/logos', json([]))
      .on('GET', '/api/templates/new/recipients', json([]))
    const { rerender, result } = renderHook(({ id }) => useCompanyData(id), { initialProps: { id: 'old' } })

    rerender({ id: 'new' })
    await waitFor(() => { expect(result.current[0]).toEqual({ id: 'new', logos: [], recipients: [] }) })
    await act(() => failOld.settle(apiError(500, 'Поздно')))

    expect(result.current[0]).toEqual({ id: 'new', logos: [], recipients: [] })
  })

  it('upsertRecipients заменяет известные и добавляет новые', () => {
    const first = makeRecipient({ id: 'a' })
    const second = makeRecipient({ id: 'b' })
    const changed = { ...first, note: 'x' }
    const added = makeRecipient({ id: 'c' })

    expect(upsertRecipients([first, second], [changed, added])).toEqual([changed, second, added])
  })
})

describe('useCompanyOperations', () => {
  it('сохраняет изменения и отметки', async () => {
    const recipient = makeRecipient()
    const marked = { ...recipient, mark: 'done' as const }
    mockApi().on('PATCH', '/api/templates/t/recipients/rec1', json(marked))
    const { hook, state } = renderOperations({ logos: [], recipients: [recipient] })

    act(() => { hook.result.current.change(recipient, { mark: 'done' }) })
    await waitFor(() => { expect(hook.result.current.notice?.text).toBe('«Ромашка»: отмечено «Логотип есть»') })
    expect(state.data.recipients).toEqual([marked])

    act(() => { hook.result.current.change(recipient, { mark: 'skip' }) })
    await waitFor(() => { expect(hook.result.current.notice?.text).toBe('«Ромашка»: отмечено «Не нужен»') })
    act(() => { hook.result.current.change(recipient, { mark: null }) })
    await waitFor(() => { expect(hook.result.current.notice?.text).toBe('«Ромашка»: отметка снята') })
    expect(hook.result.current.pendingId).toBeNull()
  })

  it('показывает ошибку запроса', async () => {
    mockApi().on('PATCH', '/api/templates/t/recipients/rec1', apiError(404, 'Компания не найдена'))
    const { hook } = renderOperations({ logos: [], recipients: [makeRecipient()] })

    act(() => { hook.result.current.change(makeRecipient(), { mark: 'done' }) })

    await waitFor(() => { expect(hook.result.current.notice).toEqual({ text: 'Компания не найдена', tone: 'error' }) })
  })

  it('привязывает логотип, спрашивая про замену', async () => {
    const recipient = makeRecipient({ logo: makeLogo({ id: 'old' }) })
    const bound = { ...recipient, logo }
    const api = mockApi()
      .on('PATCH', '/api/templates/t/recipients/rec1', json(bound))
      .on('GET', '/api/templates/t/recipients', json([bound]))
    const confirm = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const { hook, state } = renderOperations({ logos: [logo], recipients: [recipient] }, confirm)

    await act(() => hook.result.current.bind(recipient, logo))
    expect(api.calls).toHaveLength(0)

    await act(() => hook.result.current.bind(recipient, logo))
    expect(api.requests('PATCH', '/api/templates/t/recipients/rec1')[0].body).toEqual({ logo_id: 'l1' })
    expect(state.data.recipients).toEqual([bound])
    expect(hook.result.current.notice?.text).toBe('Логотип привязан к «Ромашка»')

    await act(() => hook.result.current.bind(makeRecipient(), logo))
    expect(confirm).toHaveBeenCalledTimes(2)
  })

  it('удаляет компанию после подтверждения', async () => {
    const withLogo = makeRecipient({ id: 'a', logo })
    const plain = makeRecipient({ id: 'b' })
    mockApi()
      .on('DELETE', '/api/templates/t/recipients/a', noContent())
      .on('DELETE', '/api/templates/t/recipients/b', noContent())
    const confirm = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true)
    const { hook, state } = renderOperations({ logos: [logo], recipients: [withLogo, plain] }, confirm)

    await act(() => hook.result.current.remove(withLogo))
    expect(state.data.recipients).toHaveLength(2)
    await act(() => hook.result.current.remove(withLogo))
    await act(() => hook.result.current.remove(plain))

    expect(state.data.recipients).toEqual([])
    expect(confirm.mock.calls.map(call => (call[0] as { message: string }).message)).toEqual([
      'Присланный логотип останется и появится как «Не из списка».',
      'Присланный логотип останется и появится как «Не из списка».',
      'Именная ссылка компании перестанет быть именной.',
    ])
  })

  it('удаляет логотип и отвязывает его от компании', async () => {
    const recipient = makeRecipient({ logo })
    const other = makeRecipient({ id: 'other' })
    mockApi().on('DELETE', '/api/templates/t/logos/l1', noContent())
    const confirm = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true)
    const { hook, state } = renderOperations({ logos: [logo], recipients: [recipient, other] }, confirm)

    await act(() => hook.result.current.removeLogo(logo, 'Ромашка'))
    expect(state.data.logos).toHaveLength(1)
    await act(() => hook.result.current.removeLogo(logo, 'Ромашка'))

    expect(state.data).toEqual({ logos: [], recipients: [{ ...recipient, logo: null }, other] })
  })

  it('добавляет компании', async () => {
    const added = [makeRecipient({ id: 'a' }), makeRecipient({ id: 'b' })]
    mockApi().on('POST', '/api/templates/t/recipients', json(added, 201))
    const { hook, state } = renderOperations({ logos: [], recipients: [] })

    await act(() => hook.result.current.add([{ company: 'Ромашка', email: null }]))

    expect(state.data.recipients).toEqual(added)
    expect(hook.result.current.notice?.text).toMatch(/^Добавлено: 2 компании\./)
  })

  it('сохраняет компанию из окна', async () => {
    const recipient = makeRecipient()
    mockApi().on('PATCH', '/api/templates/t/recipients/rec1', json({ ...recipient, note: 'x' }))
    const { hook, state } = renderOperations({ logos: [], recipients: [recipient] })

    await act(() => hook.result.current.save(recipient, { note: 'x' }))

    expect(state.data.recipients[0].note).toBe('x')
  })
})

function companies(count: number): Recipient[] {
  return Array.from({ length: count }, (_, index) => makeRecipient({ company: `К${String(index)}`, id: `r${String(index)}` }))
}

function replyWithSent(error: string | null = null) {
  return mockApi().on('POST', '/api/templates/t/recipients/invites', call => {
    const { ids } = call.body as { ids: string[] }
    const sent = ids.map(id => makeRecipient({ id, invited_at: '2026-12-15T12:00:00Z' }))
    return json({ error, recipients: error ? sent.slice(0, 1) : sent })
  })
}

describe('приглашения', () => {
  it('одной компании шлёт письмо без подтверждения', async () => {
    replyWithSent()
    const [recipient] = companies(1)
    const { confirm, hook, state } = renderOperations({ logos: [], recipients: [recipient] })

    await act(() => hook.result.current.invite([recipient]))

    expect(confirm).not.toHaveBeenCalled()
    expect(hook.result.current.notice).toEqual({ text: 'Письмо отправлено: «К0»', tone: 'success' })
    expect(state.data.recipients[0].invited_at).not.toBeNull()
  })

  it('многим шлёт пачками по десять после подтверждения', async () => {
    const api = replyWithSent()
    const list = companies(23)
    list[0] = { ...list[0], invited_at: '2026-12-01T12:00:00Z' }
    const { confirm, hook } = renderOperations({ logos: [], recipients: list })

    await act(() => hook.result.current.invite(list))

    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Каждой компании уйдёт её именная ссылка. Новых писем: 22, напоминаний: 1.',
      title: 'Отправить письма: 23 компании?',
    }))
    expect(api.calls.map(call => (call.body as { ids: string[] }).ids.length)).toEqual([10, 10, 3])
    expect(hook.result.current.notice).toEqual({ text: 'Письма отправлены: 23', tone: 'success' })
  })

  it('останавливается на ошибке и показывает, сколько ушло', async () => {
    replyWithSent('Не отправлено «К1»: почта недоступна')
    const list = companies(12)
    const { hook } = renderOperations({ logos: [], recipients: list })

    await act(() => hook.result.current.invite(list))

    expect(hook.result.current.notice).toEqual({
      text: 'Отправлено 1 из 12. Не отправлено «К1»: почта недоступна',
      tone: 'error',
    })
  })

  it('сообщает, если ни одно письмо не ушло', async () => {
    mockApi().on('POST', '/api/templates/t/recipients/invites', json({ error: null, recipients: [] }))
    const list = companies(2)
    const { hook } = renderOperations({ logos: [], recipients: list })

    await act(() => hook.result.current.invite(list))

    expect(hook.result.current.notice?.text).toBe('Письма не отправлены: список компаний изменился. Обновите страницу')
  })

  it('ничего не шлёт без подтверждения', async () => {
    const api = replyWithSent()
    const list = companies(2)
    const { hook } = renderOperations({ logos: [], recipients: list }, vi.fn(() => Promise.resolve(false)))

    await act(() => hook.result.current.invite(list))

    expect(api.calls).toHaveLength(0)
  })
})
