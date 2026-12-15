import { act, screen, waitFor, within } from '@testing-library/react'
import { useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearTemplatesSnapshot, getTemplates } from '../features/templates/api/templatesApi'
import { makeRecipient, makeTemplate } from '../test/factories'
import { apiError, deferred, json, mockApi, noContent } from '../test/http'
import { renderRoute } from '../test/render'
import { Component as TemplateNewPage } from './template-new/ui/TemplateNewPage'
import { Component as TemplatePage } from './template/ui/TemplatePage'
import { Component as TemplatesPage } from './templates/ui/TemplatesPage'

const source = makeTemplate({ id: 'src', name: 'Форум 2025', notify: true, padding_left: 10 })
const created = makeTemplate({ id: 'made', name: 'Форум 2025' })

function RouteState() {
  const location = useLocation()
  return <pre data-testid="route-state">{JSON.stringify({ path: location.pathname, state: location.state as unknown })}</pre>
}

function routeState() {
  return JSON.parse(screen.getByTestId('route-state').textContent) as { path: string; state: Record<string, unknown> }
}

const templateRoute = [{ element: <RouteState />, path: '/templates/:templateId' }]

describe('список шаблонов', () => {
  beforeEach(() => {
    clearTemplatesSnapshot()
  })

  it('загружает шаблоны и ищет по названию', async () => {
    mockApi().on('GET', '/api/templates', json([makeTemplate({ id: 'a', name: 'Форум' }), makeTemplate({ id: 'b', name: 'Выставка' })]))
    const { user } = renderRoute(<TemplatesPage />)

    expect(screen.getByText('Загружаем шаблоны…')).toBeInTheDocument()
    expect(await screen.findByText('2 шаблона')).toBeInTheDocument()
    await user.type(screen.getByRole('searchbox'), 'фор')
    expect(screen.getByText('1 шаблон')).toBeInTheDocument()
    await user.type(screen.getByRole('searchbox'), 'zzz')
    expect(screen.getByText('По запросу «форzzz» ничего не найдено.')).toBeInTheDocument()
  })

  it('без шаблонов предлагает создать первый', async () => {
    mockApi().on('GET', '/api/templates', json([]))
    renderRoute(<TemplatesPage />)

    expect(await screen.findByText('Шаблонов пока нет')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Создайте первый шаблон' })).toHaveAttribute('href', '/templates/new')
  })

  it('показывает ошибку загрузки', async () => {
    mockApi().on('GET', '/api/templates', apiError(500, 'Сервер упал'))
    renderRoute(<TemplatesPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Сервер упал')
  })

  it('сразу показывает снимок и не прячет его при ошибке обновления', async () => {
    mockApi().on('GET', '/api/templates', json([makeTemplate({ name: 'Из снимка' })]))
    await getTemplates()
    const api = mockApi().on('GET', '/api/templates', apiError(500, 'Сервер упал'))
    renderRoute(<TemplatesPage />)

    expect(screen.getByText('Из снимка')).toBeInTheDocument()
    await waitFor(() => { expect(api.calls).toHaveLength(1) })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('не трогает состояние после ухода со страницы', async () => {
    let reply = deferred()
    mockApi().on('GET', '/api/templates', () => reply.promise)
    const first = renderRoute(<TemplatesPage />)
    first.unmount()
    await act(() => reply.settle(apiError(500, 'x')))
    expect(first.container).toBeEmptyDOMElement()

    reply = deferred()
    mockApi().on('GET', '/api/templates', () => reply.promise)
    const second = renderRoute(<TemplatesPage />)
    second.unmount()
    await act(() => reply.settle(json([])))
    expect(second.container).toBeEmptyDOMElement()
  })
})

describe('новый шаблон', () => {
  it('подсвечивает ошибки и ставит фокус на первое неверное поле', async () => {
    const api = mockApi()
    const { user } = renderRoute(<TemplateNewPage />)

    expect(screen.getByRole('heading', { name: 'Новый шаблон' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Создать шаблон' }))

    expect(screen.getByText('Введите название шаблона')).toBeInTheDocument()
    await waitFor(() => { expect(screen.getByLabelText('Название')).toHaveFocus() })
    expect(api.calls).toHaveLength(0)
  })

  it('создаёт шаблон и открывает его страницу', async () => {
    const api = mockApi().on('POST', '/api/templates', json(created, 201))
    const { user } = renderRoute(<TemplateNewPage />, { routes: templateRoute })

    await user.type(screen.getByLabelText('Название'), 'Форум 2025')
    await user.click(screen.getByRole('button', { name: 'Создать шаблон' }))

    await waitFor(() => { expect(routeState().path).toBe('/templates/made') })
    expect(routeState().state).toMatchObject({ companiesFailed: false, created: true, source: null, template: created })
    expect(api.calls[0].body).toMatchObject({ name: 'Форум 2025', width: 400 })
  })

  it('показывает ошибку создания и не шлёт форму дважды', async () => {
    mockApi().on('POST', '/api/templates', apiError(422, 'Охранные отступы не должны занимать всю плашку'))
    const { user } = renderRoute(<TemplateNewPage />)

    await user.type(screen.getByLabelText('Название'), 'Форум')
    await user.click(screen.getByRole('button', { name: 'Создать шаблон' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Охранные отступы не должны занимать всю плашку')

    const api = mockApi().on('POST', '/api/templates', () => deferred().promise)
    await user.click(screen.getByRole('button', { name: 'Создать шаблон' }))
    screen.getByRole<HTMLButtonElement>('button', { name: 'Создаём…' }).form?.requestSubmit()
    expect(api.calls).toHaveLength(1)
  })

  it('похожий шаблон берёт параметры, уведомления и компании исходного', async () => {
    const recipients = Array.from({ length: 501 }, (_, index) => makeRecipient({ company: `К${String(index)}`, id: `r${String(index)}` }))
    const api = mockApi()
      .on('GET', '/api/templates/src', json(source))
      .on('GET', '/api/templates/src/recipients', json(recipients))
      .on('POST', '/api/templates', json(created, 201))
      .on('PATCH', '/api/templates/made', json({ ...created, notify: true }))
      .on('POST', '/api/templates/made/recipients', json([], 201))
    const { user } = renderRoute(<TemplateNewPage />, { path: '/templates/new', routes: templateRoute, url: '/templates/new?from=src' })

    expect(screen.getByText('Загружаем исходный шаблон…')).toBeInTheDocument()
    expect(await screen.findByLabelText('Название')).toHaveValue('Форум 2025')
    expect(screen.getByRole('heading', { name: 'Похожий шаблон' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'По сторонам' })).toBeChecked()
    expect(screen.getByRole('link', { name: 'К исходному шаблону' })).toHaveAttribute('href', '/templates/src')
    await user.click(screen.getByRole('button', { name: 'Создать шаблон' }))

    await waitFor(() => { expect(routeState().path).toBe('/templates/made') })
    expect(api.requests('PATCH', '/api/templates/made')[0].body).toEqual({ notify: true })
    expect(api.requests('POST', '/api/templates/made/recipients').map(call => (call.body as { items: unknown[] }).items.length)).toEqual([500, 1])
    expect(routeState().state).toMatchObject({
      companiesFailed: false,
      source: { id: 'src', isOpen: true, name: 'Форум 2025' },
      template: { notify: true },
    })
  })

  it('без переноса компаний и при сбое уведомлений всё равно создаёт шаблон', async () => {
    const api = mockApi()
      .on('GET', '/api/templates/src', json(source))
      .on('GET', '/api/templates/src/recipients', json([makeRecipient()]))
      .on('POST', '/api/templates', json(created, 201))
      .on('PATCH', '/api/templates/made', apiError(500, 'x'))
    const { user } = renderRoute(<TemplateNewPage />, { path: '/templates/new', routes: templateRoute, url: '/templates/new?from=src' })

    await user.click(await screen.findByRole('checkbox', { name: /Перенести компании из исходного шаблона \(1\)/u }))
    await user.click(screen.getByRole('button', { name: 'Создать шаблон' }))

    await waitFor(() => { expect(routeState().state).toMatchObject({ companiesFailed: false, template: { notify: false } }) })
    expect(api.requests('POST', '/api/templates/made/recipients')).toHaveLength(0)
  })

  it('сообщает, если компании перенести не удалось', async () => {
    mockApi()
      .on('GET', '/api/templates/src', json({ ...source, notify: false }))
      .on('GET', '/api/templates/src/recipients', json([makeRecipient()]))
      .on('POST', '/api/templates', json(created, 201))
      .on('POST', '/api/templates/made/recipients', apiError(500, 'x'))
    const { user } = renderRoute(<TemplateNewPage />, { path: '/templates/new', routes: templateRoute, url: '/templates/new?from=src' })

    await user.click(await screen.findByRole('button', { name: 'Создать шаблон' }))

    await waitFor(() => { expect(routeState().state).toMatchObject({ companiesFailed: true }) })
  })

  it('если исходный шаблон не загрузился, предлагает создать с нуля', async () => {
    mockApi()
      .on('GET', '/api/templates/src', apiError(404, 'Шаблон не найден'))
      .on('GET', '/api/templates/src/recipients', json([]))
    renderRoute(<TemplateNewPage />, { path: '/templates/new', url: '/templates/new?from=src' })

    expect(await screen.findByRole('alert')).toHaveTextContent('Шаблон не найден')
    expect(screen.getByRole('link', { name: 'Создать с нуля' })).toHaveAttribute('href', '/templates/new')
    expect(screen.getByRole('link', { name: 'Мои шаблоны' })).toHaveAttribute('href', '/templates')
  })

  it('не обновляет ушедшую страницу похожего шаблона', async () => {
    let reply = deferred()
    mockApi()
      .on('GET', '/api/templates/src', () => reply.promise)
      .on('GET', '/api/templates/src/recipients', json([]))
    const first = renderRoute(<TemplateNewPage />, { path: '/templates/new', url: '/templates/new?from=src' })
    first.unmount()
    await act(() => reply.settle(json(source)))
    expect(first.container).toBeEmptyDOMElement()

    reply = deferred()
    mockApi()
      .on('GET', '/api/templates/src', () => reply.promise)
      .on('GET', '/api/templates/src/recipients', json([]))
    const second = renderRoute(<TemplateNewPage />, { path: '/templates/new', url: '/templates/new?from=src' })
    second.unmount()
    await act(() => reply.settle(apiError(500, 'x')))
    expect(second.container).toBeEmptyDOMElement()
  })
})

describe('страница шаблона', () => {
  const template = makeTemplate({ id: 't', name: 'Форум' })

  function serve(changes: Partial<typeof template> = {}) {
    return mockApi()
      .on('GET', '/api/templates/t', json({ ...template, ...changes }))
      .on('GET', '/api/templates/t/logos', json([]))
      .on('GET', '/api/templates/t/recipients', json([]))
  }

  function open(state?: unknown) {
    return renderRoute(<TemplatePage />, {
      path: '/templates/:templateId',
      routes: [{ element: <p>Список шаблонов</p>, path: '/templates' }],
      state,
      url: '/templates/t',
    })
  }

  it('загружает шаблон и показывает параметры', async () => {
    serve({ background_color: null, padding_left: 5, upload_formats: ['png'] })
    open()

    expect(screen.getByText('Загружаем шаблон…')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Форум' })).toBeInTheDocument()
    expect(screen.getByText('прозрачный')).toBeInTheDocument()
    expect(screen.getByText('сверху 20, справа 20, снизу 20, слева 5 px')).toBeInTheDocument()
    expect(screen.getByText(`${globalThis.location.origin}/t/t`)).toBeInTheDocument()
    expect(await screen.findByText(/Знаете, у кого собираете логотипы/u)).toBeInTheDocument()
  })

  it('показывает ошибку загрузки шаблона и компаний', async () => {
    mockApi()
      .on('GET', '/api/templates/t', apiError(404, 'Шаблон не найден'))
      .on('GET', '/api/templates/t/logos', apiError(500, 'Логотипы недоступны'))
      .on('GET', '/api/templates/t/recipients', json([]))
    open()

    expect(await screen.findByRole('alert')).toHaveTextContent('Шаблон не найден')
    expect(screen.getByRole('link', { name: 'К списку шаблонов' })).toHaveAttribute('href', '/templates')

    serve().on('GET', '/api/templates/t/logos', apiError(500, 'Логотипы недоступны'))
    const view = open()
    expect(await view.findByText('Логотипы недоступны')).toBeInTheDocument()
  })

  it('после создания показывает подсказки и закрывает сбор в исходном шаблоне', async () => {
    const api = serve()
      .on('PATCH', '/api/templates/src', apiError(500, 'x'))
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(callback => { callback(0); return 0 })
    const { user } = open({
      companiesFailed: true,
      created: true,
      source: { id: 'src', isOpen: true, name: 'Форум 2025' },
      template,
    })

    expect(screen.getByRole('heading', { name: 'Форум' })).toBeInTheDocument()
    expect(screen.getByText('Шаблон создан, но компании перенести не удалось. Добавьте их вручную.')).toBeInTheDocument()
    expect(screen.getByText('Шаблон создан. Скопируйте ссылку и отправьте её компаниям.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Закрыть сбор' }))
    expect(await screen.findByText(/Не получилось, попробуйте ещё раз/u)).toBeInTheDocument()

    api.on('PATCH', '/api/templates/src', json({ ...source, is_open: false }))
    await user.click(screen.getByRole('button', { name: 'Закрыть сбор' }))
    expect(await screen.findByText(/Сбор в «Форум 2025» закрыт/u)).toHaveFocus()
    expect(api.requests('PATCH', '/api/templates/src').at(-1)?.body).toEqual({ is_open: false })

    await user.click(screen.getByRole('button', { name: 'Скопировать ссылку' }))
    expect(screen.queryByText('Шаблон создан. Скопируйте ссылку и отправьте её компаниям.')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Скопировано' })).toBeInTheDocument()
  })

  it('пока закрывает исходный сбор, кнопка занята; закрытый исходный не упоминает', async () => {
    serve().on('PATCH', '/api/templates/src', () => deferred().promise)
    const first = open({ created: true, source: { id: 'src', isOpen: true, name: 'Старый' }, template })

    await first.user.click(screen.getByRole('button', { name: 'Закрыть сбор' }))
    expect(screen.getByRole('button', { name: 'Закрываем…' })).toBeDisabled()
    first.unmount()

    open({ created: true, source: { id: 'src', isOpen: false, name: 'Старый' }, template })
    expect(screen.queryByText(/Старый/u)).not.toBeInTheDocument()
  })

  it('стирает состояние перехода, чтобы F5 не показал его снова', async () => {
    serve()
    const { router } = open({ created: true, source: null, template })

    await waitFor(() => { expect(router.state.location.state).toBeNull() })
    expect(screen.getByText('Шаблон создан. Скопируйте ссылку и отправьте её компаниям.')).toBeInTheDocument()
  })

  it('шаблон из состояния другого адреса не используется', async () => {
    serve()
    open({ template: makeTemplate({ id: 'other', name: 'Чужой' }) })

    expect(await screen.findByRole('heading', { name: 'Форум' })).toBeInTheDocument()
  })

  it('открывает и закрывает сбор, сообщает об ошибке', async () => {
    const api = serve()
      .on('PATCH', '/api/templates/t', call => json({ ...template, ...(call.body as object) }))
    const { user } = open()

    await user.click(await screen.findByRole('button', { name: 'Закрыть сбор логотипов' }))
    expect(await screen.findByText('Сбор закрыт')).toBeInTheDocument()
    expect(screen.getByText('Сбор закрыт, приглашения по почте недоступны.')).toBeInTheDocument()

    api.on('PATCH', '/api/templates/t', apiError(500, 'Не вышло'))
    await user.click(screen.getByRole('button', { name: 'Открыть сбор логотипов' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Не вышло')
  })

  it('сообщает, если ссылку скопировать не вышло', async () => {
    serve()
    const { user } = open()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))

    await user.click(await screen.findByRole('button', { name: 'Скопировать ссылку' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось скопировать. Выделите ссылку вручную.')
  })

  it('удаляет шаблон после подтверждения', async () => {
    const api = serve().on('DELETE', '/api/templates/t', noContent())
    const { user } = open()

    await user.click(await screen.findByRole('button', { name: 'Удалить шаблон' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Отмена' }))
    expect(api.requests('DELETE', '/api/templates/t')).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Удалить шаблон' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить шаблон' }))

    expect(await screen.findByText('Список шаблонов')).toBeInTheDocument()
  })

  it('добавляет приглашённую компанию в список', async () => {
    serve().on('POST', '/api/templates/t/invites', json(makeRecipient({ company: '', email: 'new@x.ru', id: 'n' }), 201))
    const { user } = open()

    await user.type(await screen.findByLabelText('Почта компании'), 'new@x.ru')
    await user.click(screen.getByRole('button', { name: 'Отправить' }))

    expect(await screen.findByRole('heading', { name: 'new@x.ru' })).toBeInTheDocument()
  })

  it('переходит к другому шаблону без старых данных', async () => {
    serve()
      .on('GET', '/api/templates/u', json(makeTemplate({ id: 'u', name: 'Другой' })))
      .on('GET', '/api/templates/u/logos', json([]))
      .on('GET', '/api/templates/u/recipients', json([]))
    const { router } = open({ created: true, source: null, template })

    await act(() => router.navigate('/templates/u'))

    expect(await screen.findByRole('heading', { name: 'Другой' })).toBeInTheDocument()
    expect(screen.queryByText('Шаблон создан. Скопируйте ссылку и отправьте её компаниям.')).not.toBeInTheDocument()
  })

  it('не обновляет ушедшую страницу', async () => {
    let reply = deferred()
    mockApi()
      .on('GET', '/api/templates/t', () => reply.promise)
      .on('GET', '/api/templates/t/logos', json([]))
      .on('GET', '/api/templates/t/recipients', json([]))
    const first = open()
    first.unmount()
    await act(() => reply.settle(json(template)))
    expect(first.container).toBeEmptyDOMElement()

    reply = deferred()
    mockApi()
      .on('GET', '/api/templates/t', () => reply.promise)
      .on('GET', '/api/templates/t/logos', json([]))
      .on('GET', '/api/templates/t/recipients', json([]))
    const second = open()
    second.unmount()
    await act(() => reply.settle(apiError(500, 'x')))
    expect(second.container).toBeEmptyDOMElement()
  })
})
