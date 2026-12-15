import { describe, expect, it, vi } from 'vitest'
import { paint, pixelAt } from '../../../test/images'
import { clearBackground, colorDistance } from './backgroundRemoval'

const WHITE = new Uint8ClampedArray([255, 255, 255])

function inside(x: number, y: number, from: number, to: number) {
  return x >= from && x <= to && y >= from && y <= to
}

// Буква «О» на белом: чёрное кольцо, просвет внутри и серый пиксель сглаживания у края.
function letterO() {
  return paint(30, 30, (x, y) => {
    if (x === 7 && y === 15) {
      return [128, 128, 128, 255]
    }
    if (inside(x, y, 8, 21) && !inside(x, y, 12, 17)) {
      return [0, 0, 0, 255]
    }
    return [255, 255, 255, 255]
  })
}

describe('colorDistance', () => {
  it('берёт наибольшую разницу по каналам', () => {
    expect(colorDistance(new Uint8ClampedArray([10, 200, 30, 255]), 0, new Uint8ClampedArray([0, 190, 90]))).toBe(60)
  })
})

describe('clearBackground', () => {
  it('убирает внешний фон и просвет буквы, сохраняя саму букву', () => {
    const image = letterO()

    clearBackground(image, WHITE)

    expect(pixelAt(image, 0, 0)[3]).toBe(0)
    expect(pixelAt(image, 14, 14)[3]).toBe(0)
    expect(pixelAt(image, 9, 9)).toEqual([0, 0, 0, 255])
  })

  it('делает край полупрозрачным и вычитает примесь фона', () => {
    const image = letterO()

    clearBackground(image, WHITE)

    const edge = pixelAt(image, 7, 15)
    expect(edge[3]).toBe(127)
    expect(edge[0]).toBeLessThan(5)
  })

  it('оставляет светлую деталь в глубине логотипа, но чистит её край у просвета', () => {
    const image = paint(60, 60, (x, y) => {
      const isHole = y >= 10 && y <= 11 && x >= 10 && x <= 40
      const isDetail = y >= 13 && y <= 45 && x >= 15 && x <= 45
      return inside(x, y, 5, 54) && !isHole && !isDetail ? [0, 0, 0, 255] : [255, 255, 255, 255]
    })

    clearBackground(image, WHITE)

    expect(pixelAt(image, 20, 10)[3]).toBe(0)
    expect(pixelAt(image, 20, 13)[3]).toBe(0)
    expect(pixelAt(image, 30, 30)).toEqual([255, 255, 255, 255])
  })
})

describe('backgroundWorker', () => {
  it('чистит фон в отдельном потоке и возвращает пиксели', async () => {
    const post = vi.fn()
    vi.stubGlobal('postMessage', post)
    await import('./backgroundWorker')
    const pixels = letterO()

    globalThis.dispatchEvent(new MessageEvent('message', { data: { background: WHITE, pixels } }))

    expect(post).toHaveBeenCalledWith(pixels, { transfer: [pixels.data.buffer] })
    expect(pixelAt(pixels, 0, 0)[3]).toBe(0)
  })
})
