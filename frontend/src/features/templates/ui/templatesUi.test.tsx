import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { makeRecipient, makeTemplate } from '../../../test/factories'
import { apiError, deferred, json, mockApi } from '../../../test/http'
import { fakeAuth, renderRoute } from '../../../test/render'
import { defaultValues, readPlate, type FormErrors, type FormValues } from '../lib/templateForm'
import { InviteForm } from './InviteForm'
import { NotifyToggle } from './NotifyToggle'
import { PlateThumb } from './PlateThumb'
import { TemplateForm } from './TemplateForm'
import { TemplatePreview } from './TemplatePreview'
import { TemplateRow } from './TemplateRow'

function setClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
}

function Form({ errors = {}, initial = defaultValues, onSubmit = vi.fn() }: Readonly<{
  errors?: FormErrors
  initial?: FormValues
  onSubmit?: () => void
}>) {
  const [values, setValues] = useState(initial)
  return (
    <>
      <TemplateForm
        error={null}
        errors={errors}
        isPending={false}
        onChange={patch => { setValues(current => ({ ...current, ...patch })) }}
        onSubmit={event => { event.preventDefault(); onSubmit() }}
        values={values}
      />
      <output data-testid="values">{JSON.stringify(values)}</output>
    </>
  )
}

function currentValues(): FormValues {
  return JSON.parse(screen.getByTestId('values').textContent) as FormValues
}

describe('TemplateForm', () => {
  it('меняет основные поля, размер и форматы', async () => {
    const user = userEvent.setup()
    render(<Form />)

    await user.type(screen.getByLabelText('Название'), 'Форум')
    await user.type(screen.getByLabelText('Описание'), 'Для сайта')
    await user.clear(screen.getByLabelText('Ширина, px'))
    await user.type(screen.getByLabelText('Ширина, px'), '640')
    await user.clear(screen.getByLabelText('Высота, px'))
    await user.type(screen.getByLabelText('Высота, px'), '320')
    await user.click(screen.getByRole('button', { name: '512×512' }))
    await user.click(screen.getByRole('checkbox', { name: 'SVG' }))
    await user.click(screen.getByRole('checkbox', { name: 'SVG' }))
    await user.click(screen.getByRole('checkbox', { name: 'PNG' }))
    await user.click(screen.getByRole('radio', { name: 'WebP' }))

    expect(currentValues()).toMatchObject({
      description: 'Для сайта',
      height: '512',
      name: 'Форум',
      outputFormat: 'webp',
      uploadFormats: ['svg', 'jpg'],
      width: '512',
    })
    expect(screen.getByRole('button', { name: '512×512' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('меняет фон: цвет из палитры, вручную и прозрачный', async () => {
    const user = userEvent.setup()
    render(<Form />)
    const hex = screen.getByLabelText('Цвет фона в формате #RRGGBB')

    await user.clear(hex)
    await user.type(hex, '#ab')
    expect(screen.getByLabelText('Выбрать цвет')).toHaveValue('#ffffff')
    await user.type(hex, 'cdef')
    expect(currentValues().backgroundColor).toBe('#ABCDEF')
    expect(screen.getByLabelText('Выбрать цвет')).toHaveValue('#abcdef')

    fireEvent.change(screen.getByLabelText('Выбрать цвет'), { target: { value: '#112233' } })
    expect(currentValues().backgroundColor).toBe('#112233')

    await user.click(screen.getByRole('radio', { name: 'Прозрачный' }))
    expect(currentValues().transparent).toBe(true)
    expect(hex).toBeDisabled()
    await user.click(screen.getByRole('radio', { name: 'Цвет' }))
    expect(currentValues().transparent).toBe(false)
  })

  it('переключает отступы между общими и по сторонам', async () => {
    const user = userEvent.setup()
    render(<Form />)

    await user.clear(screen.getByLabelText('Со всех сторон, px'))
    await user.type(screen.getByLabelText('Со всех сторон, px'), '12')
    await user.click(screen.getByRole('radio', { name: 'По сторонам' }))
    expect(currentValues().padding).toEqual({ bottom: '12', left: '12', right: '12', top: '12' })

    await user.clear(screen.getByLabelText('Слева, px'))
    await user.type(screen.getByLabelText('Слева, px'), '4')
    expect(currentValues().padding.left).toBe('4')
    expect(screen.getByText('Логотип останется внутри безопасной области.')).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Общие' }))
    expect(currentValues().paddingMode).toBe('all')
  })

  it('показывает ошибки полей и связывает их с полями', () => {
    const errors: FormErrors = {
      background: 'Цвет в формате #RRGGBB',
      height: 'От 32 до 4000 px',
      name: 'Введите название шаблона',
      outputFormat: 'Прозрачный фон недоступен для JPG',
      padding: 'Отступы не должны занимать всю плашку',
      uploadFormats: 'Выберите хотя бы один формат',
      width: 'От 32 до 4000 px',
    }
    const { unmount } = render(<Form errors={errors} />)

    expect(screen.getAllByRole('alert')).toHaveLength(7)
    expect(screen.getByLabelText('Название')).toHaveAttribute('aria-invalid', 'true')

    unmount()
    render(<Form errors={errors} initial={{ ...defaultValues, paddingMode: 'sides' }} />)
    expect(screen.getByLabelText('Сверху, px')).toHaveAttribute('aria-describedby', 'padding-error')
  })

  it('показывает ошибку отправки, свои поля и состояние отправки', () => {
    render(
      <TemplateForm error="Сервер недоступен" errors={{}} isPending onChange={vi.fn()} onSubmit={vi.fn()} values={defaultValues}>
        <p>Дополнительно</p>
      </TemplateForm>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Сервер недоступен')
    expect(screen.getByText('Дополнительно')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Создаём…' })).toBeDisabled()
  })
})

describe('TemplatePreview и PlateThumb', () => {
  it('рисует плашку с безопасной зоной', () => {
    const { container } = render(<TemplatePreview outputFormat="webp" plate={readPlate({ ...defaultValues, width: '1312' })} />)

    expect(container.querySelector('.template-preview__header span')).toHaveTextContent('1312 × 220 px - WebP')
    expect(screen.getByText(/Место для логотипа 1248 ×/u)).toBeInTheDocument()
  })

  it('без плашки просит указать размер', () => {
    render(<TemplatePreview outputFormat="png" plate={null} />)

    expect(screen.getByText('Укажите размер плашки и отступы, чтобы увидеть предпросмотр.')).toBeInTheDocument()
  })

  it('прозрачная плашка в превью показана шахматкой', () => {
    const { container } = render(
      <>
        <TemplatePreview outputFormat="png" plate={readPlate({ ...defaultValues, transparent: true })} />
        <PlateThumb box={{ height: 48, width: 72 }} template={makeTemplate({ background_color: null })} />
        <PlateThumb box={{ height: 48, width: 72 }} template={makeTemplate()} />
      </>,
    )

    expect(container.querySelector('.plate--transparent')).toBeInTheDocument()
    expect(container.querySelectorAll('.plate-thumb__plate.checkerboard')).toHaveLength(1)
  })
})

describe('TemplateRow', () => {
  it('ведёт на шаблон и копирует ссылку', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    const { user } = renderRoute(<ul><TemplateRow template={makeTemplate({ id: 'abc', is_open: false })} /></ul>)
    setClipboard(writeText)

    expect(screen.getByText('Сбор закрыт')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Открыть страницу для компаний' })).toHaveAttribute('href', `${globalThis.location.origin}/t/abc`)
    await user.click(screen.getByRole('button', { name: 'Скопировать ссылку для компаний' }))
    expect(writeText).toHaveBeenCalledWith(`${globalThis.location.origin}/t/abc`)
    expect(screen.getByRole('button', { name: 'Ссылка скопирована' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Партнёры форума' }))
    expect(screen.getByTestId('location')).toHaveTextContent('/templates/abc')
  })

  it('сообщает, если ссылку скопировать не вышло', async () => {
    const { user } = renderRoute(<ul><TemplateRow template={makeTemplate()} /></ul>)
    setClipboard(() => Promise.reject(new Error('denied')))

    await user.click(screen.getByRole('button', { name: 'Скопировать ссылку для компаний' }))

    expect(screen.getByRole('button', { name: 'Не удалось скопировать' })).toBeInTheDocument()
  })
})

describe('InviteForm', () => {
  it('отправляет приглашение и очищает поле', async () => {
    const user = userEvent.setup()
    const onInvited = vi.fn()
    const recipient = makeRecipient()
    const api = mockApi().on('POST', '/api/templates/tpl1/invites', json(recipient, 201))
    render(<InviteForm onInvited={onInvited} template={makeTemplate()} />)

    await user.type(screen.getByLabelText('Почта компании'), ' pr@romashka.ru ')
    await user.click(screen.getByRole('button', { name: 'Отправить' }))

    expect(await screen.findByText(/Приглашение отправлено на pr@romashka.ru/u)).toBeInTheDocument()
    expect(api.calls[0].body).toEqual({ email: 'pr@romashka.ru' })
    expect(onInvited).toHaveBeenCalledWith(recipient)
    expect(screen.getByLabelText('Почта компании')).toHaveValue('')
  })

  it('показывает ошибку и не даёт отправить дважды', async () => {
    const user = userEvent.setup()
    const reply = deferred()
    mockApi().on('POST', '/api/templates/tpl1/invites', () => reply.promise)
    render(<InviteForm onInvited={vi.fn()} template={makeTemplate()} />)

    await user.type(screen.getByLabelText('Почта компании'), 'pr@romashka.ru')
    await user.click(screen.getByRole('button', { name: 'Отправить' }))
    expect(screen.getByRole('button', { name: 'Отправляем…' })).toBeDisabled()
    reply.resolve(apiError(503, 'Отправка писем не настроена'))

    expect(await screen.findByRole('alert')).toHaveTextContent('Отправка писем не настроена')
  })

  it('при закрытом сборе приглашать нельзя', () => {
    render(<InviteForm onInvited={vi.fn()} template={makeTemplate({ is_open: false })} />)

    expect(screen.getByText('Сбор закрыт, приглашения по почте недоступны.')).toBeInTheDocument()
  })
})

describe('NotifyToggle', () => {
  it('включает уведомления и показывает почту организатора', async () => {
    const onChange = vi.fn()
    const updated = makeTemplate({ notify: true })
    const api = mockApi().on('PATCH', '/api/templates/tpl1', json(updated))
    const { user } = renderRoute(<NotifyToggle onChange={onChange} template={makeTemplate()} />)

    expect(screen.getByText('org@example.com')).toBeInTheDocument()
    await user.click(screen.getByRole('switch'))

    await waitFor(() => { expect(onChange).toHaveBeenCalledWith(updated) })
    expect(api.calls[0].body).toEqual({ notify: true })
  })

  it('показывает ошибку; без входа почту не показывает', async () => {
    mockApi().on('PATCH', '/api/templates/tpl1', apiError(404, 'Шаблон не найден'))
    const { user } = renderRoute(<NotifyToggle onChange={vi.fn()} template={makeTemplate({ notify: true })} />, {
      auth: fakeAuth({ status: 'guest', user: null }),
    })

    await user.click(screen.getByRole('switch'))

    expect(await screen.findByRole('alert')).toHaveTextContent('Шаблон не найден')
    expect(screen.queryByText('org@example.com')).not.toBeInTheDocument()
  })
})
