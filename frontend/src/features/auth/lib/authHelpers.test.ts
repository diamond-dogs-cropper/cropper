import { describe, expect, it } from 'vitest'
import { ApiError } from '../../../shared/api/apiClient'
import { getAuthErrorMessage } from './authError'
import { getSafeRedirect } from './getSafeRedirect'
import { readField } from './readField'

describe('getSafeRedirect', () => {
  it.each([
    ['?from=%2Ftemplates%2Fabc', '/templates/abc'],
    ['?from=/t/x?r=1', '/t/x?r=1'],
    ['', '/fallback'],
    ['?from=https://evil.example', '/fallback'],
    ['?from=//evil.example', '/fallback'],
    [String.raw`?from=/\evil.example`, '/fallback'],
  ])('%s ведёт на %s', (search, expected) => {
    expect(getSafeRedirect(search, '/fallback')).toBe(expected)
  })
})

describe('readField', () => {
  it('читает строку и заменяет файл или пустоту на пустую строку', () => {
    const data = new FormData()
    data.set('email', 'a@b.ru')
    data.set('file', new File(['x'], 'x.txt'))

    expect(readField(data, 'email')).toBe('a@b.ru')
    expect(readField(data, 'file')).toBe('')
    expect(readField(data, 'missing')).toBe('')
  })
})

describe('getAuthErrorMessage', () => {
  it('берёт текст ошибки сервера, иначе говорит о связи', () => {
    expect(getAuthErrorMessage(new ApiError(401, { message: 'Неверная почта или пароль' }))).toBe(
      'Неверная почта или пароль',
    )
    expect(getAuthErrorMessage(new Error('x'))).toBe('Не удалось связаться с сервером. Попробуйте ещё раз.')
  })
})
