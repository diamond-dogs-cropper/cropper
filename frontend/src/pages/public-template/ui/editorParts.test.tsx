import { act, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { makeLogo } from '../../../test/factories'
import { json, mockApi } from '../../../test/http'
import { Tour } from './Tour'
import { useLogoSending } from './useLogoSending'

const hints = [
  { target: 'first', text: 'Первая подсказка' },
  { target: 'missing', text: 'Вторая подсказка' },
]

function target(bottom: number) {
  const element = document.createElement('div')
  element.dataset.tour = 'first'
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ height: 40, width: 100, x: 700, y: bottom - 40 }))
  document.body.append(element)
  return element
}

describe('Tour', () => {
  it('ставит карточку под элементом или над ним и следит за размером окна', async () => {
    const user = userEvent.setup()
    const element = target(100)
    render(<Tour hints={hints} label="Подсказка" storageKey="tour" />)

    const card = document.querySelector<HTMLElement>('.crop-tour__card')
    expect(card?.style.top).toBe('120px')
    expect(card?.style.left).toBe(`${String(globalThis.innerWidth - 336)}px`)

    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ height: 40, width: 100, x: 0, y: globalThis.innerHeight - 40 }))
    act(() => { globalThis.dispatchEvent(new Event('resize')) })
    expect(card?.style.top).toBe(`${String(globalThis.innerHeight - 40 - 190)}px`)
    expect(card?.style.left).toBe('16px')

    await user.click(screen.getByRole('button', { name: 'Далее' }))
    expect(document.querySelector('.crop-tour__spot')).not.toBeInTheDocument()
    expect(document.querySelector<HTMLElement>('.crop-tour__card')?.style.top).toBe('')
    element.remove()
  })

  it('закрывается по Escape и запоминает это', () => {
    render(<Tour hints={hints} label="Подсказка" storageKey="tour" />)

    act(() => { screen.getByRole<HTMLDialogElement>('dialog').close() })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(localStorage.getItem('tour')).toBe('1')
  })

  it('без localStorage не показывается сама и не падает при закрытии', async () => {
    const user = userEvent.setup()
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('denied') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('denied') })
    const { unmount } = render(<Tour hints={hints} label="Подсказка" storageKey="tour" />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    unmount()

    render(<Tour hints={hints} isForced label="Подсказка" storageKey="tour" />)
    await user.click(screen.getByRole('button', { name: 'Пропустить' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('EditorHistory на Mac', () => {
  it('подписывает клавишу ⌘', async () => {
    vi.resetModules()
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)')
    const { EditorHistory } = await import('./EditorHistory')
    const history = { canRedo: false, canUndo: false, onRedo: vi.fn(), onReset: vi.fn(), onUndo: vi.fn() }

    render(<EditorHistory history={history} />)

    expect(screen.getByRole('button', { name: /Отменить/u })).toHaveAttribute('title', 'Отменить (⌘Z)')
  })
})

describe('useLogoSending', () => {
  it('показывает ошибку подготовки файла как есть', async () => {
    const { result } = renderHook(() => useLogoSending('t', null))

    await act(() => result.current.send('Ромашка', () => Promise.reject(new Error('Готовое изображение больше 10 МБ'))))

    expect(result.current.error).toBe('Готовое изображение больше 10 МБ')
  })

  it('запоминает отправленный логотип', async () => {
    mockApi().on('POST', '/api/public/templates/t/logos', json(makeLogo(), 201))
    const { result } = renderHook(() => useLogoSending('t', 'rec1'))

    await act(() => result.current.send('Ромашка', () => Promise.resolve(new Blob(['png']))))

    expect(result.current.sent).toEqual(makeLogo())
    expect(result.current.isSending).toBe(false)
  })
})
