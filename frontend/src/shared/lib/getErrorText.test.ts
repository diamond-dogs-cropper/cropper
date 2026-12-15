import { describe, expect, it } from 'vitest'
import { getErrorText } from './getErrorText'

describe('getErrorText', () => {
  it('берёт текст из Error, а для остального — запасную фразу', () => {
    expect(getErrorText(new Error('Файл больше 10 МБ'), 'Ошибка')).toBe('Файл больше 10 МБ')
    expect(getErrorText('сбой', 'Ошибка')).toBe('Ошибка')
  })
})
