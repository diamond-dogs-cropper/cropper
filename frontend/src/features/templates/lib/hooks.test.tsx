import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useCopyLink } from './useCopyLink'
import { useHistory } from './useHistory'
import { isTypingTarget, useKeyDown } from './useKeyDown'

function setClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
}

describe('useHistory', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('отменяет и повторяет изменения', () => {
    const { result } = renderHook(() => useHistory(0))

    act(() => { result.current.change(value => value + 1) })
    act(() => { result.current.change(value => value + 1) })
    expect(result.current.value).toBe(2)
    expect(result.current.canUndo).toBe(true)

    act(() => { result.current.undo() })
    act(() => { result.current.undo() })
    expect(result.current.value).toBe(0)
    expect(result.current.canUndo).toBe(false)
    expect(result.current.canRedo).toBe(true)

    act(() => { result.current.redo() })
    expect(result.current.value).toBe(1)
    act(() => { result.current.change(value => value + 10) })
    expect(result.current.canRedo).toBe(false)
  })

  it('пустая отмена и повтор ничего не делают', () => {
    const { result } = renderHook(() => useHistory({ x: 1 }))
    const before = result.current.value

    act(() => { result.current.undo() })
    act(() => { result.current.redo() })
    act(() => { result.current.change(value => ({ ...value })) })

    expect(result.current.value).toBe(before)
    expect(result.current.canUndo).toBe(false)
  })

  it('склеивает быстрые изменения одной группы в один шаг', () => {
    vi.useFakeTimers({ now: 1000, toFake: ['Date'] })
    const { result } = renderHook(() => useHistory(0))

    act(() => { result.current.change(() => 1, 'drag') })
    vi.setSystemTime(1500)
    act(() => { result.current.change(() => 2, 'drag') })
    vi.setSystemTime(3000)
    act(() => { result.current.change(() => 3, 'drag') })
    act(() => { result.current.change(() => 4, 'scale') })

    act(() => { result.current.undo() })
    expect(result.current.value).toBe(3)
    act(() => { result.current.undo() })
    expect(result.current.value).toBe(2)
    act(() => { result.current.undo() })
    expect(result.current.value).toBe(0)
  })

  it('сбрасывает к начальному значению отменяемым шагом', () => {
    const { result } = renderHook(() => useHistory(0))
    act(() => { result.current.restart(3) })
    act(() => { result.current.change(() => 8) })
    act(() => { result.current.undo() })
    act(() => { result.current.redo() })

    act(() => { result.current.reset() })
    expect(result.current.value).toBe(3)
    act(() => { result.current.undo() })

    expect(result.current.value).toBe(8)
  })

    it('начинает историю заново', () => {
    const { result } = renderHook(() => useHistory(0))
    act(() => { result.current.change(() => 5) })

    act(() => { result.current.restart(7) })

    expect(result.current.value).toBe(7)
    expect(result.current.canUndo).toBe(false)
  })
})

describe('useCopyLink', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('копирует ссылку и через пару секунд возвращается в исходное состояние', async () => {
    vi.useFakeTimers()
    const writeText = vi.fn(() => Promise.resolve())
    setClipboard(writeText)
    const { result } = renderHook(() => useCopyLink())

    await act(() => result.current[1]('https://x'))
    expect(writeText).toHaveBeenCalledWith('https://x')
    expect(result.current[0]).toBe('copied')

    act(() => { vi.advanceTimersByTime(2500) })
    expect(result.current[0]).toBe('idle')
  })

  it('сообщает, если скопировать не вышло', async () => {
    setClipboard(() => Promise.reject(new Error('denied')))
    const { result } = renderHook(() => useCopyLink())

    await act(() => result.current[1]('https://x'))

    expect(result.current[0]).toBe('failed')
  })
})

describe('useKeyDown', () => {
  it('узнаёт поля ввода и окна', () => {
    document.body.innerHTML = '<input id="i"><div contenteditable id="c"></div><dialog><b id="d"></b></dialog><p id="p"></p>'

    expect(isTypingTarget(document.querySelector('#i'))).toBe(true)
    expect(isTypingTarget(document.querySelector('#c'))).toBe(true)
    expect(isTypingTarget(document.querySelector('#d'))).toBe(true)
    expect(isTypingTarget(document.querySelector('#p'))).toBe(false)
    expect(isTypingTarget(null)).toBe(false)
    expect(isTypingTarget(globalThis as unknown as EventTarget)).toBe(false)
  })

  it('вызывает свежий обработчик и снимает подписку', () => {
    const first = vi.fn()
    const second = vi.fn()
    const { rerender, unmount } = renderHook(({ handler }) => { useKeyDown(handler) }, {
      initialProps: { handler: first },
    })

    rerender({ handler: second })
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
    unmount()
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'b' }))

    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })
})
