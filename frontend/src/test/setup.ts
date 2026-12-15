import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// В jsdom нет модальных окон, ImageData и прокрутки к элементу, поэтому даём простые замены.
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.open = true
}

HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.open = false
  this.dispatchEvent(new Event('close'))
}

Element.prototype.scrollIntoView = function scrollIntoView() {
  // прокрутки в jsdom нет
}

class TestImageData {
  readonly colorSpace = 'srgb'
  readonly data: Uint8ClampedArray
  readonly height: number
  readonly width: number

  constructor(data: Uint8ClampedArray, width: number, height?: number) {
    this.data = data
    this.width = width
    this.height = height ?? data.length / 4 / width
  }
}

globalThis.ImageData = TestImageData as unknown as typeof ImageData

afterEach(() => {
  cleanup()
  localStorage.clear()
})
