import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeTemplate } from '../../../test/factories'
import {
  installCanvas,
  installImages,
  loadedLogo,
  makeContext,
  nextImage,
  paint,
  pngFile,
  type FakeContext,
} from '../../../test/images'
import { clearBackground } from './backgroundRemoval'
import {
  CENTERED_PLACEMENT,
  FULL_CROP,
  MAX_LOGO_BYTES,
  drawLogo,
  exportLogo,
  getAcceptValue,
  getDownloadName,
  getLogoGeometry,
  hasOwnBackground,
  loadLogo,
  removeBackground,
  suggestCrop,
} from './logoFile'

const WHITE: [number, number, number, number] = [255, 255, 255, 255]
const BLACK: [number, number, number, number] = [0, 0, 0, 255]
const CLEAR: [number, number, number, number] = [0, 0, 0, 0]
const template = makeTemplate({ height: 100, padding_bottom: 10, padding_left: 10, padding_right: 10, padding_top: 10, width: 200 })

function textFile(text: string, name = 'logo.svg') {
  return new File([text], name, { type: 'image/svg+xml' })
}

// Чёрный прямоугольник 10..29 × 5..14 на фоне 40 × 20.
function boxOn(background: [number, number, number, number]) {
  return paint(40, 20, (x, y) => (x >= 10 && x <= 29 && y >= 5 && y <= 14 ? BLACK : background))
}

class FakeWorker extends EventTarget {
  static fail = false
  static clearAll = false
  terminate = vi.fn()

  postMessage(job: { background: Uint8ClampedArray; pixels: ImageData }) {
    queueMicrotask(() => {
      if (FakeWorker.fail) {
        this.dispatchEvent(new Event('error'))
        return
      }
      if (FakeWorker.clearAll) {
        job.pixels.data.fill(0)
      } else {
        clearBackground(job.pixels, job.background)
      }
      this.dispatchEvent(new MessageEvent('message', { data: job.pixels }))
    })
  }
}

let context: FakeContext
let pixels: ImageData

beforeEach(() => {
  pixels = boxOn(WHITE)
  context = makeContext(() => pixels)
  installCanvas(context)
  installImages()
  FakeWorker.fail = false
  FakeWorker.clearAll = false
  vi.stubGlobal('Worker', FakeWorker)
})

describe('loadLogo', () => {
  it('принимает PNG, JPG и SVG по содержимому, а не по имени', async () => {
    const jpg = new File([new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0])], 'photo.png')
    const svg = textFile('\uFEFF  <svg xmlns="http://www.w3.org/2000/svg"></svg>', 'logo.txt')

    await expect(loadLogo(pngFile(), ['png'])).resolves.toMatchObject({ fileName: 'logo.png', sourceFormat: 'png' })
    await expect(loadLogo(jpg, ['jpg'])).resolves.toMatchObject({ sourceFormat: 'jpg' })
    await expect(loadLogo(svg, ['svg'])).resolves.toMatchObject({ sourceFormat: 'svg', url: 'blob:test/3' })
  })

  it.each([
    [new File([], 'empty.png'), 'Выбран пустой файл'],
    [new File([new Uint8Array(MAX_LOGO_BYTES + 1)], 'big.png'), 'Файл больше 10 МБ'],
    [new File(['GIF89a'], 'x.gif'), 'Файл не подходит. Загрузите логотип в формате PNG или SVG'],
    [new File([new Uint8Array([0xFF, 0xD8, 0xFF])], 'x.jpg'), 'Формат JPG не принимается. Загрузите логотип в формате PNG или SVG'],
    [textFile('<svg><script>alert(1)</script></svg>'), 'SVG содержит неподдерживаемые активные элементы'],
    [textFile('<svg><foreignObject></foreignObject></svg>'), 'SVG содержит неподдерживаемые активные элементы'],
    [textFile('<svg><image href="https://x/y.png"/></svg>'), 'SVG не должен ссылаться на внешние ресурсы'],
    [textFile("<svg><use xlink:href='//x/y.svg#a'/></svg>"), 'SVG не должен ссылаться на внешние ресурсы'],
  ])('%#: отклоняет файл', async (file, message) => {
    await expect(loadLogo(file, ['png', 'svg'])).rejects.toThrow(message)
  })

  it('сообщает о битом файле и о картинке без пикселей', async () => {
    const revoke = installImages()
    nextImage.error = true
    await expect(loadLogo(pngFile(), ['png'])).rejects.toThrow('Файл повреждён или формат не подходит')

    nextImage.error = false
    nextImage.width = 0
    await expect(loadLogo(pngFile(), ['png'])).rejects.toThrow('В изображении нет видимых пикселей')
    expect(revoke).toHaveBeenCalledTimes(2)
  })

  it('строит accept для поля выбора файла', () => {
    expect(getAcceptValue(['svg', 'jpg'])).toBe('image/svg+xml,.svg,image/jpeg,.jpg,.jpeg')
  })
})

describe('hasOwnBackground', () => {
  const image = loadedLogo(40, 20).image

  it('видит фон, отличный от цвета плашки', () => {
    pixels = boxOn([200, 0, 0, 255])
    expect(hasOwnBackground(image, '#FFFFFF')).toBe(true)
    expect(hasOwnBackground(image, '#C80000')).toBe(false)
  })

  it('на прозрачной плашке любой фон заметен, как и пёстрые углы', () => {
    expect(hasOwnBackground(image, null)).toBe(true)
    pixels = paint(40, 20, x => (x === 0 ? BLACK : WHITE))
    expect(hasOwnBackground(image, '#FFFFFF')).toBe(true)
  })

  it('у прозрачной картинки своего фона нет', () => {
    pixels = boxOn(CLEAR)
    expect(hasOwnBackground(image, '#FFFFFF')).toBe(false)
  })

  it('без доступа к пикселям ничего не утверждает', () => {
    context.getImageData.mockImplementation(() => {
      throw new DOMException('tainted', 'SecurityError')
    })
    expect(hasOwnBackground(image, '#FFFFFF')).toBe(false)
    installCanvas(null)
    expect(hasOwnBackground(image, '#FFFFFF')).toBe(false)
  })
})

describe('suggestCrop', () => {
  it('обрезает однотонные и прозрачные поля с запасом в два пикселя', () => {
    const expected = { height: 14 / 20, width: 24 / 40, x: 8 / 40, y: 3 / 20 }
    expect(suggestCrop(loadedLogo(40, 20).image)).toEqual(expected)
    pixels = boxOn(CLEAR)
    expect(suggestCrop(loadedLogo(40, 20).image)).toEqual(expected)
  })

  it('уменьшает большую картинку для анализа', () => {
    suggestCrop(loadedLogo(1600, 800).image)

    expect(context.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 800, 400)
  })

  it('без полей, без логотипа и без пикселей оставляет картинку целиком', () => {
    pixels = paint(40, 20, x => (x === 0 ? BLACK : WHITE))
    expect(suggestCrop(loadedLogo(40, 20).image)).toBe(FULL_CROP)
    pixels = paint(40, 20, () => WHITE)
    expect(suggestCrop(loadedLogo(40, 20).image)).toBe(FULL_CROP)
    installCanvas(null)
    expect(suggestCrop(loadedLogo(40, 20).image)).toBe(FULL_CROP)
  })
})

describe('removeBackground', () => {
  it('убирает фон в воркере и отдаёт новый PNG', async () => {
    const result = await removeBackground(loadedLogo(40, 20, 'jpg'))

    expect(result).toMatchObject({ fileName: 'logo.png', sourceFormat: 'png' })
    const [cleaned] = context.putImageData.mock.lastCall as [ImageData]
    expect(cleaned.data[3]).toBe(0)
    expect(pixels.data[3]).toBe(255)
  })

  it.each([
    ['пёстрые углы', () => { pixels = paint(40, 20, x => (x === 0 ? BLACK : WHITE)) }, 'Не удалось определить цвет фона: углы картинки разного цвета'],
    ['пустой результат', () => { FakeWorker.clearAll = true }, 'После удаления фона ничего не осталось'],
    ['сбой воркера', () => { FakeWorker.fail = true }, 'Не удалось убрать фон'],
    ['нет canvas', () => { installCanvas(null) }, 'Браузер не поддерживает обработку изображений'],
  ])('%s', async (_name, prepare, message) => {
    prepare()

    await expect(removeBackground(loadedLogo(40, 20))).rejects.toThrow(message)
  })
})

const wide = loadedLogo(400, 100)

describe('размещение', () => {
  it('вписывает логотип в безопасную зону и двигает его', () => {
    const centered = getLogoGeometry(wide, FULL_CROP, template, CENTERED_PLACEMENT)
    expect(centered).toEqual({
      height: 45,
      sourceHeight: 100,
      sourceWidth: 400,
      sourceX: 0,
      sourceY: 0,
      width: 180,
      x: 10,
      y: 27.5,
    })

    const corner = getLogoGeometry(wide, { height: 0.5, width: 0.5, x: 0.5, y: 0.5 }, template, { scale: 50, x: 0, y: 1 })
    expect(corner).toMatchObject({ sourceX: 200, sourceY: 50, width: 90, x: 10, y: 67.5 })
  })

  it('рисует превью уменьшенным, с фоном и в высоком качестве', () => {
    const canvas = document.createElement('canvas')

    drawLogo(canvas, { crop: FULL_CROP, logo: wide, placement: CENTERED_PLACEMENT, template }, 100)

    expect([canvas.width, canvas.height]).toEqual([100, 50])
    expect(context.scale).toHaveBeenCalledWith(0.5, 0.5)
    expect(context.fillStyle).toBe('#FFFFFF')
    expect(context.fillRect).toHaveBeenCalledWith(0, 0, 200, 100)
    expect(context.imageSmoothingQuality).toBe('high')
    expect(context.drawImage).toHaveBeenCalledWith(wide.image, 0, 0, 400, 100, 10, 27.5, 180, 45)
  })

  it('прозрачную плашку не заливает', () => {
    const canvas = document.createElement('canvas')

    drawLogo(canvas, { crop: FULL_CROP, logo: wide, placement: CENTERED_PLACEMENT, template: { ...template, background_color: null } })

    expect([canvas.width, canvas.height]).toEqual([200, 100])
    expect(context.fillRect).not.toHaveBeenCalled()
  })

  it('без canvas сообщает об ошибке', () => {
    installCanvas(null)

    expect(() => {
      drawLogo(document.createElement('canvas'), { crop: FULL_CROP, logo: wide, placement: CENTERED_PLACEMENT, template })
    }).toThrow('Браузер не поддерживает обработку изображений')
  })

})

describe('экспорт', () => {
  it('экспортирует в формат шаблона или в PNG', async () => {
    const toBlob = installCanvas(context)
    const layout = { crop: FULL_CROP, logo: wide, placement: CENTERED_PLACEMENT, template: { ...template, output_format: 'jpg' as const } }

    await expect(exportLogo(layout)).resolves.toHaveProperty('type', 'image/jpeg')
    await expect(exportLogo(layout, 'png')).resolves.toHaveProperty('type', 'image/png')
    await expect(exportLogo(layout, 'webp')).resolves.toHaveProperty('type', 'image/webp')
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.92)
  })

  it('не отдаёт файл больше 10 МБ и пустой результат', async () => {
    const layout = { crop: FULL_CROP, logo: wide, placement: CENTERED_PLACEMENT, template }
    installCanvas(context, MAX_LOGO_BYTES + 1)
    await expect(exportLogo(layout)).rejects.toThrow('Готовое изображение больше 10 МБ. Уменьшите масштаб логотипа')

    installCanvas(context).mockImplementation(callback => { callback(null) })
    await expect(exportLogo(layout)).rejects.toThrow('Не удалось подготовить изображение')
  })

  it('называет скачанный файл по исходному имени и размеру', () => {
    expect(getDownloadName('Лого.final.svg', template)).toBe('Лого.final_200x100.png')
    expect(getDownloadName('.svg', template)).toBe('logo_200x100.png')
  })
})
