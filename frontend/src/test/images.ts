import { vi } from 'vitest'

type Rgba = [number, number, number, number]

export function paint(width: number, height: number, color: (x: number, y: number) => Rgba): ImageData {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      data.set(color(x, y), (y * width + x) * 4)
    }
  }
  return new ImageData(data, width, height)
}

export function pixelAt(image: ImageData, x: number, y: number): number[] {
  const index = (y * image.width + x) * 4
  return [...image.data.subarray(index, index + 4)]
}

// Картинка, которая «загружается» сразу: размер задаёт тест, пустой размер даёт ошибку загрузки.
export const nextImage: { error: boolean; height: number; width: number } = { error: false, height: 100, width: 200 }

export class FakeImage extends EventTarget {
  naturalHeight = 0
  naturalWidth = 0
  private source = ''

  get src() {
    return this.source
  }

  set src(value: string) {
    this.source = value
    const { error, height, width } = nextImage
    queueMicrotask(() => {
      this.naturalWidth = width
      this.naturalHeight = height
      this.dispatchEvent(new Event(error ? 'error' : 'load'))
    })
  }
}

export function makeContext(pixels: () => ImageData) {
  return {
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    fillStyle: '',
    // Как и браузер, каждый раз отдаёт копию пикселей.
    getImageData: vi.fn(() => {
      const image = pixels()
      return new ImageData(new Uint8ClampedArray(image.data), image.width, image.height)
    }),
    imageSmoothingQuality: 'low',
    putImageData: vi.fn(),
    scale: vi.fn(),
  }
}

export type FakeContext = ReturnType<typeof makeContext>

export function installCanvas(context: FakeContext | null, blobSize = 100) {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    context as unknown as CanvasRenderingContext2D,
  )
  return vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type) => {
    callback(new Blob([new Uint8Array(blobSize)], { type }))
  })
}

export function installImages() {
  nextImage.error = false
  nextImage.width = 200
  nextImage.height = 100
  vi.stubGlobal('Image', FakeImage)
  let count = 0
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
    count += 1
    return `blob:test/${String(count)}`
  })
  return vi.spyOn(URL, 'revokeObjectURL').mockImplementation(vi.fn())
}

export function loadedLogo(width = 200, height = 100, sourceFormat: 'png' | 'jpg' | 'svg' = 'png') {
  const image = new FakeImage()
  image.naturalWidth = width
  image.naturalHeight = height
  return {
    sourceFormat,
    fileName: 'logo.png',
    image: image as unknown as HTMLImageElement,
    url: 'blob:test/logo',
  }
}

export function pngFile(name = 'logo.png', size = 64): File {
  const bytes = new Uint8Array(size)
  bytes.set([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
  return new File([bytes], name, { type: 'image/png' })
}
