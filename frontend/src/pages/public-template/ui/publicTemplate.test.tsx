import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearBackground } from '../../../features/templates/lib/backgroundRemoval'
import { MAX_LOGO_BYTES } from '../../../features/templates/lib/logoFile'
import { makeLogo, makePublicTemplate } from '../../../test/factories'
import { apiError, deferred, json, mockApi } from '../../../test/http'
import {
  installCanvas,
  installImages,
  makeContext,
  nextImage,
  paint,
  pngFile,
  type FakeContext,
} from '../../../test/images'
import { renderRoute } from '../../../test/render'
import type { PublicTemplate } from '../../../features/templates/model/templates.types'
import { Component as PublicTemplatePage } from './PublicTemplatePage'

const WHITE: [number, number, number, number] = [255, 255, 255, 255]
const BLACK: [number, number, number, number] = [0, 0, 0, 255]
const CLEAR: [number, number, number, number] = [0, 0, 0, 0]

// Логотип 200 × 100: чёрный прямоугольник 50..149 × 25..74 на прозрачном или белом фоне.
function logoPixels(background: [number, number, number, number]) {
  return paint(200, 100, (x, y) => (x >= 50 && x < 150 && y >= 25 && y < 75 ? BLACK : background))
}

// Воркер отвечает сразу или, если hold, когда тест вызовет отложенный ответ из held.
class FakeWorker extends EventTarget {
  static fail = false
  static hold = false
  static held: (() => void)[] = []
  terminate = vi.fn()

  postMessage(job: { background: Uint8ClampedArray; pixels: ImageData }) {
    const finish = () => {
      if (FakeWorker.fail) {
        this.dispatchEvent(new Event('error'))
        return
      }
      clearBackground(job.pixels, job.background)
      this.dispatchEvent(new MessageEvent('message', { data: job.pixels }))
    }
    if (FakeWorker.hold) {
      FakeWorker.held.push(finish)
    } else {
      queueMicrotask(finish)
    }
  }
}

async function releaseWorker() {
  await act(() => Promise.resolve(FakeWorker.held.shift()?.()))
}

let context: FakeContext
let pixels: ImageData
let revoke: ReturnType<typeof installImages>

beforeEach(() => {
  pixels = logoPixels(CLEAR)
  context = makeContext(() => pixels)
  installCanvas(context)
  revoke = installImages()
  FakeWorker.fail = false
  FakeWorker.hold = false
  FakeWorker.held = []
  vi.stubGlobal('Worker', FakeWorker)
  localStorage.setItem('cropper-editor-tour-done', '1')
  localStorage.setItem('cropper-crop-tour-done', '1')
})

function serve(template: Partial<PublicTemplate> = {}) {
  return mockApi().on('GET', /^\/api\/public\/templates\/t\?/u, json(makePublicTemplate({ id: 't', ...template })))
}

function open(url = '/t/t') {
  return renderRoute(<PublicTemplatePage />, { path: '/t/:templateId', url })
}

async function openWithLogo(template: Partial<PublicTemplate> = {}, url?: string) {
  const api = serve(template)
  const view = open(url)
  await view.user.upload(await screen.findByLabelText(/Перетащите сюда логотип/u), pngFile())
  await screen.findByRole('heading', { name: 'Логотип на плашке' })
  return { ...view, api }
}

function plate() {
  const element = document.querySelector<HTMLElement>('[data-tour="plate"]')
  if (!element) {
    throw new Error('Нет плашки')
  }
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ height: 220, width: 400, x: 0, y: 0 }))
  return element
}

function offsetText() {
  return screen.getByRole('button', { name: 'Центрировать' }).nextElementSibling?.textContent
}

describe('открытие ссылки', () => {
  it('пока грузится, показывает скелетон', () => {
    mockApi().on('GET', /^\/api\/public\/templates\/t\?/u, () => deferred().promise)
    open()

    expect(screen.getByText('Загружаем параметры шаблона…')).toBeInTheDocument()
  })

  it.each([
    [apiError(404, 'Шаблон не найден'), 'Ссылка не найдена'],
    [apiError(500, 'Упал'), 'Не удалось открыть ссылку'],
    [json(makePublicTemplate({ id: 't', is_open: false })), 'Сбор логотипов завершён'],
  ])('%#: показывает «%s»', async (response, title) => {
    mockApi().on('GET', /^\/api\/public\/templates\/t\?/u, response)
    open()

    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument()
  })

  it('не обновляет ушедшую страницу', async () => {
    let reply = deferred()
    mockApi().on('GET', /^\/api\/public\/templates\/t\?/u, () => reply.promise)
    const first = open()
    first.unmount()
    await act(() => reply.settle(apiError(500, 'x')))
    expect(first.container).toBeEmptyDOMElement()

    reply = deferred()
    mockApi().on('GET', /^\/api\/public\/templates\/t\?/u, () => reply.promise)
    const second = open()
    second.unmount()
    await act(() => reply.settle(json(makePublicTemplate())))
    expect(second.container).toBeEmptyDOMElement()
  })

  it('по именной ссылке называет компанию и предупреждает о замене', async () => {
    const api = serve({ recipient: { company: 'Ромашка', logo_sent_at: '2026-12-01T12:00:00Z' } })
    open('/t/t?r=rec1')

    expect(await screen.findByText(/для компании «Ромашка»/u)).toBeInTheDocument()
    expect(screen.getByText(/Вы уже прислали логотип 1 декабря/u)).toBeInTheDocument()
    expect(api.calls[0].url).toBe('/api/public/templates/t?r=rec1')
  })

  it('перечисляет требования к файлу', async () => {
    serve({ background_color: null, description: 'Нужен горизонтальный логотип', upload_formats: ['jpg'] })
    open()

    expect(await screen.findByText('Нужен горизонтальный логотип')).toBeInTheDocument()
    expect(screen.getByText('Принимаются файлы JPG, до 10 МБ.')).toBeInTheDocument()
    expect(screen.getByText('У JPG лишние поля убираются на следующем шаге.')).toBeInTheDocument()
    expect(screen.queryByText(/Лучше всего подойдёт/u)).not.toBeInTheDocument()
    expect(screen.getByText('прозрачный')).toBeInTheDocument()
  })
})

describe('выбор файла', () => {
  it('показывает ошибку неподходящего файла', async () => {
    serve({ upload_formats: ['svg'] })
    open()

    fireEvent.change(await screen.findByLabelText(/Перетащите сюда логотип/u), { target: { files: [pngFile()] } })

    expect(await screen.findByRole('alert')).toHaveTextContent('Формат PNG не принимается. Загрузите логотип в формате SVG')
    expect(screen.getByText(/Лучше всего подойдёт SVG/u)).toBeInTheDocument()
  })

  it('принимает файл перетаскиванием', async () => {
    serve()
    open()
    const prompt = await screen.findByText('Перетащите сюда логотип')
    const dropzone = prompt.closest('label')
    if (!dropzone) {
      throw new Error('Нет зоны загрузки')
    }

    fireEvent.dragOver(dropzone)
    fireEvent.drop(dropzone, { dataTransfer: { files: { item: () => null } } })
    expect(screen.queryByRole('heading', { name: 'Логотип на плашке' })).not.toBeInTheDocument()
    fireEvent.drop(dropzone, { dataTransfer: { files: { item: () => pngFile() } } })

    expect(await screen.findByRole('heading', { name: 'Логотип на плашке' })).toBeInTheDocument()
  })

  it('пустой выбор ничего не делает', async () => {
    serve()
    open()
    const input = await screen.findByLabelText(/Перетащите сюда логотип/u)

    fireEvent.change(input, { target: { files: [] } })

    expect(screen.getByText('Перетащите сюда логотип')).toBeInTheDocument()
  })

  it('берёт последний выбранный файл, даже если первый загрузился позже', async () => {
    serve()
    open()
    const input = await screen.findByLabelText(/Перетащите сюда логотип/u)

    fireEvent.change(input, { target: { files: [pngFile('first.png')] } })
    fireEvent.change(input, { target: { files: [new File([], 'broken.png')] } })
    fireEvent.change(input, { target: { files: [pngFile('second.png')] } })

    expect(await screen.findByText('second.png')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(revoke).toHaveBeenCalledWith('blob:test/1')
  })

  it('заменяет файл и освобождает прежний', async () => {
    const { user } = await openWithLogo()

    await user.click(screen.getByRole('button', { name: 'Заменить файл' }))

    expect(screen.getByText('Перетащите сюда логотип')).toBeInTheDocument()
    expect(revoke).toHaveBeenCalledWith('blob:test/1')
  })
})

describe('размещение', () => {
  it('двигает логотип стрелками, меняет размер и центрирует', async () => {
    const { user } = await openWithLogo()
    expect(offsetText()).toBe('по центру')

    await user.keyboard('-')
    expect(screen.getByText('95 %')).toBeInTheDocument()
    await user.keyboard('{ArrowRight}{ArrowDown}')
    expect(offsetText()).toBe('→ 1 px, ↓ 1 px')
    await user.keyboard('{Shift>}{ArrowLeft}{ArrowUp}{/Shift}')
    expect(offsetText()).toBe('← 9 px, ↑ 4 px')

    await user.keyboard('_=+')
    expect(screen.getByText('100 %')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Размер'), { target: { value: '20' } })
    await user.keyboard('-')
    expect(screen.getByText('20 %')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Центрировать' }))
    expect(offsetText()).toBe('по центру')
  })

  it('не реагирует на клавиши с модификаторами, в полях ввода и на прочие клавиши', async () => {
    const { user } = await openWithLogo()

    await user.keyboard('{Alt>}{ArrowRight}{/Alt}{Control>}{ArrowRight}{/Control}{Meta>}{ArrowRight}{/Meta}a')
    await user.type(screen.getByLabelText('Название компании'), '{ArrowRight}')

    expect(offsetText()).toBe('по центру')
  })

  it('перетаскивается мышью с прилипанием к центру и направляющими', async () => {
    await openWithLogo()
    const element = plate()

    fireEvent.pointerMove(element, { clientX: 10, clientY: 10 })
    fireEvent.pointerDown(element, { clientX: 200, clientY: 110, pointerId: 1 })
    expect(document.querySelectorAll('.placement-plate__guide--centered')).toHaveLength(2)
    fireEvent.pointerMove(element, { clientX: 1000, clientY: 1000 })
    expect(offsetText()).toBe('→ 7 px')
    expect(document.querySelectorAll('.placement-plate__guide--centered')).toHaveLength(1)
    fireEvent.pointerMove(element, { clientX: 201, clientY: 110 })
    expect(offsetText()).toBe('по центру')
    fireEvent.pointerUp(element)
    expect(document.querySelector('.placement-plate__guide')).not.toBeInTheDocument()

    fireEvent.pointerDown(element, { clientX: 0, clientY: 0, pointerId: 1 })
    fireEvent.pointerCancel(element)
    fireEvent.pointerMove(element, { clientX: 300, clientY: 0 })
    expect(offsetText()).toBe('по центру')

    fireEvent.change(screen.getByLabelText('Размер'), { target: { value: '50' } })
    fireEvent.pointerDown(element, { clientX: 200, clientY: 110, pointerId: 1 })
    fireEvent.pointerMove(element, { clientX: 200, clientY: 300 })
    expect(offsetText()).toBe('↓ 45 px')
    expect(document.querySelectorAll('.placement-plate__guide--centered')).toHaveLength(1)
  })

  it('логотип во всю ширину по горизонтали не двигается', async () => {
    nextImage.width = 400
    nextImage.height = 20
    await openWithLogo({ padding_bottom: 0, padding_left: 0, padding_right: 0, padding_top: 0 })
    const element = plate()

    fireEvent.pointerDown(element, { clientX: 0, clientY: 0, pointerId: 1 })
    fireEvent.pointerMove(element, { clientX: 300, clientY: 0 })
    await screen.findByText('по центру')

    fireEvent.keyDown(globalThis.document.body, { key: 'ArrowRight' })
    expect(offsetText()).toBe('по центру')
  })

  it('предупреждает, что маленький растровый логотип растянут', async () => {
    nextImage.width = 20
    nextImage.height = 10
    await openWithLogo()

    expect(screen.getByText(/Логотип растянут больше исходного размера/u)).toBeInTheDocument()
  })

  it('на прозрачной плашке показывает шахматку', async () => {
    await openWithLogo({ background_color: null })

    expect(document.querySelector('.placement-plate.plate--transparent')).toBeInTheDocument()
  })
})

describe('фон логотипа', () => {
  it('убирает фон, возвращает и снова убирает без повторной обработки', async () => {
    pixels = logoPixels(WHITE)
    const { user } = await openWithLogo({ background_color: '#000000' })
    const workers = vi.spyOn(FakeWorker.prototype, 'postMessage')

    await user.click(screen.getByRole('button', { name: 'Убрать фон' }))
    expect(await screen.findByText('Фон убран. Проверьте края логотипа на плашке.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Вернуть фон' }))
    expect(screen.queryByText('Фон убран. Проверьте края логотипа на плашке.')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Убрать фон' }))

    expect(screen.getByText('Фон убран. Проверьте края логотипа на плашке.')).toBeInTheDocument()
    expect(workers).toHaveBeenCalledTimes(1)
  })

  it('показывает ошибку удаления фона', async () => {
    pixels = logoPixels(WHITE)
    FakeWorker.fail = true
    const { user } = await openWithLogo({ background_color: '#000000' })

    await user.click(screen.getByRole('button', { name: 'Убрать фон' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось убрать фон')
  })

  it('забывает результат и ошибку, если файл успели заменить', async () => {
    pixels = logoPixels(WHITE)
    FakeWorker.hold = true
    const { user } = await openWithLogo({ background_color: '#000000' })

    await user.click(screen.getByRole('button', { name: 'Убрать фон' }))
    await user.click(screen.getByRole('button', { name: 'Заменить файл' }))
    await releaseWorker()
    await waitFor(() => { expect(revoke).toHaveBeenCalledWith('blob:test/2') })

    await user.upload(screen.getByLabelText(/Перетащите сюда логотип/u), pngFile())
    await user.click(await screen.findByRole('button', { name: 'Убрать фон' }))
    await user.click(screen.getByRole('button', { name: 'Заменить файл' }))
    FakeWorker.fail = true
    await releaseWorker()
    await user.upload(screen.getByLabelText(/Перетащите сюда логотип/u), pngFile())
    await screen.findByRole('heading', { name: 'Логотип на плашке' })

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText('Фон убран. Проверьте края логотипа на плашке.')).not.toBeInTheDocument()
  })
})

function viewport() {
  const element = document.querySelector<HTMLElement>('.crop-editor__viewport')
  if (!element) {
    throw new Error('Нет области обрезки')
  }
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ height: 100, width: 200, x: 0, y: 0 }))
  return element
}

function frame() {
  const element = document.querySelector<HTMLElement>('.crop-editor__frame')
  if (!element) {
    throw new Error('Нет рамки')
  }
  return element
}

function drag(handle: HTMLElement, area: HTMLElement, dx: number, dy: number) {
  fireEvent.pointerDown(handle, { clientX: 100, clientY: 50, pointerId: 1 })
  fireEvent.pointerMove(area, { clientX: 100 + dx, clientY: 50 + dy })
  fireEvent.pointerUp(area)
}

describe('обрезка', () => {
  it('двигает рамку и её углы в пределах картинки', async () => {
    const { user } = await openWithLogo()
    await user.click(screen.getByRole('button', { name: 'Обрезать' }))
    const area = viewport()
    expect(frame().style.left).toBe('24%')

    drag(frame(), area, -1000, -1000)
    expect([frame().style.left, frame().style.top]).toEqual(['0%', '0%'])
    drag(screen.getByRole('button', { name: 'Изменить рамку: se' }), area, 1000, 1000)
    expect([frame().style.width, frame().style.height]).toEqual(['100%', '100%'])
    drag(screen.getByRole('button', { name: 'Изменить рамку: nw' }), area, 1000, 1000)
    expect([frame().style.width, frame().style.height]).toEqual(['4%', '4%'])
    drag(screen.getByRole('button', { name: 'Изменить рамку: sw' }), area, -1000, -1000)
    drag(screen.getByRole('button', { name: 'Изменить рамку: ne' }), area, 1000, -1000)
    expect(frame().style.width).toBe('100%')

    fireEvent.pointerMove(area, { clientX: 0, clientY: 0 })
    fireEvent.pointerCancel(area)
    expect(frame().style.width).toBe('100%')
  })

  it('применяется по Enter, но не на кнопке', async () => {
    const { user } = await openWithLogo()
    await user.click(screen.getByRole('button', { name: 'Обрезать' }))

    screen.getByRole('button', { name: 'Автообрезка' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('heading', { name: 'Обрежьте лишние поля' })).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    fireEvent.keyDown(document.body, { key: 'Enter' })

    expect(screen.getByRole('heading', { name: 'Логотип на плашке' })).toBeInTheDocument()
  })

  it('автообрезка, продолжение без обрезки и замена файла', async () => {
    const { user } = await openWithLogo()
    await user.click(screen.getByRole('button', { name: 'Обрезать' }))
    viewport()

    await user.click(screen.getByRole('button', { name: 'Продолжить без обрезки' }))
    await user.click(screen.getByRole('button', { name: 'Обрезать' }))
    expect(frame().style.left).toBe('0%')
    await user.click(screen.getByRole('button', { name: 'Автообрезка' }))
    expect(frame().style.left).toBe('24%')
    await user.click(screen.getByRole('button', { name: 'Применить обрезку' }))
    await user.click(screen.getByRole('button', { name: 'Обрезать' }))
    await user.click(screen.getByRole('button', { name: 'Заменить файл' }))

    expect(screen.getByText('Перетащите сюда логотип')).toBeInTheDocument()
  })
})

describe('история правок', () => {
  it('отменяет, повторяет и сбрасывает кнопками и клавишами', async () => {
    const { user } = await openWithLogo()

    await user.keyboard('{ArrowRight}')
    await user.click(screen.getByRole('button', { name: 'Центрировать' }))
    await user.click(screen.getByRole('button', { name: 'Отменить' }))
    expect(offsetText()).toBe('→ 1 px')
    await user.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(offsetText()).toBe('по центру')

    await user.keyboard('{Control>}z{/Control}')
    expect(offsetText()).toBe('→ 1 px')
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}')
    expect(offsetText()).toBe('по центру')
    await user.keyboard('{Meta>}я{/Meta}')
    expect(offsetText()).toBe('→ 1 px')
    await user.keyboard('{Control>}н{/Control}{Control>}y{/Control}')
    expect(offsetText()).toBe('по центру')

    await user.keyboard('{Control>}x{/Control}z')
    await user.type(screen.getByLabelText('Название компании'), '{Control>}z{/Control}')
    expect(offsetText()).toBe('по центру')

    await user.click(screen.getByRole('button', { name: 'Сбросить всё' }))
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeDisabled()
  })
})

describe('отправка', () => {
  it('требует название компании и отправляет готовый PNG', async () => {
    const logo = makeLogo({ company: 'ООО «Ромашка»' })
    const { api, user } = await openWithLogo({}, '/t/t?r=rec1')
    api.on('POST', '/api/public/templates/t/logos', json(logo, 201))

    await user.click(screen.getByRole('button', { name: 'Отправить организатору' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Укажите название компании')

    await user.type(screen.getByLabelText('Название компании'), '  ООО «Ромашка» ')
    await user.click(screen.getByRole('button', { name: 'Отправить организатору' }))

    expect(await screen.findByRole('heading', { name: 'Логотип отправлен' })).toBeInTheDocument()
    const [upload] = api.requests('POST', '/api/public/templates/t/logos')
    expect(upload.url).toContain('r=rec1')
    expect(new URLSearchParams(upload.url.split('?')[1]).get('company')).toBe('ООО «Ромашка»')
    expect((upload.body as Blob).type).toBe('image/png')
    expect(screen.getByText('logo_400x220.png - 400 × 220 px')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'На главную' })).toHaveAttribute('href', '/')
  })

  it('на экране отправки прозрачная плашка показана шахматкой', async () => {
    const { api, user } = await openWithLogo({ background_color: null })
    api.on('POST', '/api/public/templates/t/logos', json(makeLogo(), 201))

    await user.type(screen.getByLabelText('Название компании'), 'Ромашка')
    await user.click(screen.getByRole('button', { name: 'Отправить организатору' }))

    await screen.findByRole('heading', { name: 'Логотип отправлен' })
    expect(document.querySelector('.result-plate.plate--transparent')).toBeInTheDocument()
  })

  it('подставляет компанию именной ссылки', async () => {
    await openWithLogo({ recipient: { company: 'Лютик', logo_sent_at: null } })

    expect(screen.getByLabelText('Название компании')).toHaveValue('Лютик')
  })

  it('показывает ошибку сервера, сети и слишком большого файла', async () => {
    const { api, user } = await openWithLogo()
    await user.type(screen.getByLabelText('Название компании'), 'Ромашка')
    const sendButton = screen.getByRole('button', { name: 'Отправить организатору' })

    api.on('POST', '/api/public/templates/t/logos', apiError(409, 'Сбор логотипов по этой ссылке закрыт'))
    await user.click(sendButton)
    expect(await screen.findByRole('alert')).toHaveTextContent('Сбор логотипов по этой ссылке закрыт')

    api.on('POST', '/api/public/templates/t/logos', new TypeError('Failed to fetch'))
    await user.click(sendButton)
    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось отправить логотип. Попробуйте ещё раз.')

    installCanvas(context, MAX_LOGO_BYTES + 1)
    await user.click(sendButton)
    expect(await screen.findByRole('alert')).toHaveTextContent('Готовое изображение больше 10 МБ. Уменьшите масштаб логотипа')
  })

  it('пока отправляет, кнопка занята', async () => {
    const { api, user } = await openWithLogo()
    api.on('POST', '/api/public/templates/t/logos', () => deferred().promise)
    await user.type(screen.getByLabelText('Название компании'), 'Ромашка')

    await user.click(screen.getByRole('button', { name: 'Отправить организатору' }))

    expect(screen.getByRole('button', { name: 'Отправляем…' })).toBeDisabled()
  })
})

describe('скачивание', () => {
  it('скачивает файл себе до и после отправки', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(vi.fn())
    const { api, user } = await openWithLogo({ output_format: 'webp' })
    api.on('POST', '/api/public/templates/t/logos', json(makeLogo(), 201))

    await user.click(screen.getByRole('button', { name: 'Скачать WebP себе' }))
    await waitFor(() => { expect(click).toHaveBeenCalledTimes(1) })
    vi.advanceTimersByTime(1000)
    expect(revoke).toHaveBeenCalled()

    await user.type(screen.getByLabelText('Название компании'), 'Ромашка')
    await user.click(screen.getByRole('button', { name: 'Отправить организатору' }))
    await user.click(await screen.findByRole('button', { name: 'Скачать WebP' }))
    await waitFor(() => { expect(click).toHaveBeenCalledTimes(2) })
    vi.useRealTimers()
  })

  it('показывает ошибку подготовки файла', async () => {
    const { user } = await openWithLogo()
    installCanvas(context).mockImplementation(callback => { callback(null) })

    await user.click(screen.getByRole('button', { name: 'Скачать PNG себе' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось подготовить изображение')
  })
})

describe('подсказки', () => {
  it('показывает подсказки редактора при первом визите и по кнопке', async () => {
    localStorage.removeItem('cropper-editor-tour-done')
    const { user } = await openWithLogo()
    const tour = within(screen.getByRole('dialog', { name: 'Подсказка по редактору' }))

    expect(tour.getByText('Шаг 1 из 4')).toBeInTheDocument()
    await user.click(tour.getByRole('button', { name: 'Далее' }))
    await user.click(tour.getByRole('button', { name: 'Назад' }))
    expect(tour.getByText('Шаг 1 из 4')).toBeInTheDocument()
    await user.click(tour.getByRole('button', { name: 'Пропустить' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(localStorage.getItem('cropper-editor-tour-done')).toBe('1')

    await user.click(screen.getByRole('button', { name: 'Подсказки' }))
    const again = within(screen.getByRole('dialog'))
    for (let step = 0; step < 3; step += 1) {
      await user.click(again.getByRole('button', { name: 'Далее' }))
    }
    await user.click(again.getByRole('button', { name: 'Понятно' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('показывает подсказки обрезки один раз', async () => {
    localStorage.removeItem('cropper-crop-tour-done')
    const { user } = await openWithLogo()

    await user.click(screen.getByRole('button', { name: 'Обрезать' }))

    expect(screen.getByRole('dialog', { name: 'Подсказка по обрезке' })).toHaveTextContent('Шаг 1 из 3')
  })
})
