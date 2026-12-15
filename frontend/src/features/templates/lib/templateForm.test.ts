import { describe, expect, it } from 'vitest'
import { makeTemplate } from '../../../test/factories'
import { defaultValues, isHexColor, readPlate, toFormValues, validate, type FormValues } from './templateForm'

function values(changes: Partial<FormValues> = {}): FormValues {
  return { ...defaultValues, name: 'Партнёры', ...changes }
}

describe('значения формы', () => {
  it('проверяет цвет', () => {
    expect(isHexColor('#a1B2c3')).toBe(true)
    expect(isHexColor('a1b2c3')).toBe(false)
    expect(isHexColor('#abc')).toBe(false)
  })

  it('переводит шаблон в значения формы', () => {
    expect(toFormValues(makeTemplate(), 'Копия')).toMatchObject({
      backgroundColor: '#FFFFFF',
      name: 'Копия',
      paddingAll: '20',
      paddingMode: 'all',
      transparent: false,
      width: '400',
    })
    const uneven = toFormValues(makeTemplate({ background_color: null, padding_left: 5 }), 'x')
    expect(uneven).toMatchObject({ backgroundColor: '#FFFFFF', paddingMode: 'sides', transparent: true })
    expect(uneven.padding).toEqual({ bottom: '20', left: '5', right: '20', top: '20' })
  })

})

describe('validate', () => {
  it('собирает шаблон из правильной формы', () => {
    const result = validate(values({ backgroundColor: '#abcdef', description: '  Описание  ', name: '  Партнёры  ' }))

    expect(result.errors).toEqual({})
    expect(result.input).toEqual({
      background_color: '#ABCDEF',
      description: 'Описание',
      height: 220,
      name: 'Партнёры',
      output_format: 'png',
      padding_bottom: 32,
      padding_left: 32,
      padding_right: 32,
      padding_top: 32,
      upload_formats: ['svg', 'png', 'jpg'],
      width: 400,
    })
  })

  it('берёт отступы по сторонам и прозрачный фон', () => {
    const result = validate(
      values({
        padding: { bottom: '1', left: '2', right: '3', top: '4' },
        paddingMode: 'sides',
        transparent: true,
      }),
    )

    expect(result.input).toMatchObject({
      background_color: null,
      padding_bottom: 1,
      padding_left: 2,
      padding_right: 3,
      padding_top: 4,
    })
  })

})

describe('ошибки формы', () => {
  it('перечисляет все ошибки', () => {
    const result = validate(
      values({
        backgroundColor: 'white',
        height: '5000',
        name: ' ',
        paddingAll: '-1',
        uploadFormats: [],
        width: 'abc',
      }),
    )

    expect(result.input).toBeNull()
    expect(result.errors).toEqual({
      background: 'Цвет в формате #RRGGBB',
      height: 'От 32 до 4000 px',
      name: 'Введите название шаблона',
      padding: 'Отступы — целые числа не меньше 0',
      uploadFormats: 'Выберите хотя бы один формат',
      width: 'От 32 до 4000 px',
    })
  })

  it('не даёт отступам занять всю плашку и прозрачному JPG', () => {
    const tooLarge = validate(values({ paddingAll: '110' }))
    const sides = validate(values({ padding: { bottom: '0', left: '0', right: 'x', top: '0' }, paddingMode: 'sides' }))
    const jpg = validate(values({ outputFormat: 'jpg', transparent: true }))

    expect(tooLarge.errors.padding).toBe('Отступы не должны занимать всю плашку')
    expect(sides.errors.padding).toBe('Отступы — целые числа не меньше 0')
    expect(jpg.errors).toEqual({ outputFormat: 'Прозрачный фон недоступен для JPG' })
    expect(validate(values({ paddingAll: '110', width: '1' })).errors.padding).toBeUndefined()
  })

})

describe('readPlate', () => {
  it('показывает плашку только для верных размеров', () => {
    expect(readPlate(values())).toEqual({
      background: '#FFFFFF',
      height: 220,
      padding: { bottom: 32, left: 32, right: 32, top: 32 },
      width: 400,
    })
    expect(readPlate(values({ backgroundColor: 'oops' }))?.background).toBe('#FFFFFF')
    expect(readPlate(values({ transparent: true }))?.background).toBeNull()
    expect(readPlate(values({ width: '10' }))).toBeNull()
    expect(readPlate(values({ height: '' }))).toBeNull()
    expect(readPlate(values({ paddingAll: 'x' }))).toBeNull()
    expect(readPlate(values({ paddingAll: '200' }))).toBeNull()
  })
})
