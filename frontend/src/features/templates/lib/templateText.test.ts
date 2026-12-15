import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeTemplate } from '../../../test/factories'
import {
  describeBackground,
  describePadding,
  describeRowSummary,
  describeUploadFormats,
  formatCreatedAt,
  formatReceivedAt,
  formatTemplateCount,
  getFormatLabel,
  getTemplateLink,
} from './templateText'

const uneven = makeTemplate({ padding_bottom: 30, padding_left: 40, padding_right: 20, padding_top: 10 })

describe('templateText', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('подписывает форматы', () => {
    expect(getFormatLabel('webp')).toBe('WebP')
    expect(getFormatLabel('gif' as 'png')).toBe('gif')
    expect(describeUploadFormats(['png'])).toBe('PNG')
    expect(describeUploadFormats(['svg', 'png', 'jpg'])).toBe('SVG, PNG или JPG')
  })

  it('описывает фон', () => {
    expect(describeBackground(null)).toBe('прозрачный')
    expect(describeBackground('#FFFFFF')).toBe('белый #FFFFFF')
    expect(describeBackground('#112233')).toBe('#112233')
  })

  it('описывает отступы', () => {
    expect(describePadding(makeTemplate())).toBe('20\u00A0px со всех сторон')
    expect(describePadding(uneven)).toBe('сверху 10, справа 20, снизу 30, слева 40\u00A0px')
  })

  it('кратко описывает шаблон в списке', () => {
    expect(describeRowSummary(makeTemplate())).toBe('Белый фон - отступы 20 px')
    expect(describeRowSummary({ ...uneven, background_color: null })).toBe('Прозрачный фон - отступы 10/20/30/40 px')
    expect(describeRowSummary(makeTemplate({ background_color: '#000000' }))).toBe('Фон #000000 - отступы 20 px')
  })

  it('строит ссылку для компаний', () => {
    expect(getTemplateLink('abc')).toBe(`${globalThis.location.origin}/t/abc`)
  })

  it('форматирует даты', () => {
    vi.useFakeTimers({ now: new Date('2026-12-15T18:00:00Z'), toFake: ['Date'] })

    expect(formatCreatedAt('2026-12-15T12:00:00Z')).toBe('15 дек 2026')
    expect(formatReceivedAt('2026-12-15T09:05:00Z')).toBe('Сегодня, 09:05')
    expect(formatReceivedAt('2026-11-03T14:30:00Z')).toBe('3 ноября, 14:30')
  })

  it.each([
    [1, '1 шаблон'],
    [2, '2 шаблона'],
    [11, '11 шаблонов'],
  ])('%i → %s', (count, text) => {
    expect(formatTemplateCount(count)).toBe(text)
  })
})
