import { beforeEach, describe, expect, it } from 'vitest'
import { apiError, json, mockApi, noContent } from '../../../test/http'
import {
  getCurrentUser,
  login,
  logout,
  refreshCurrentUser,
  register,
  requestPasswordReset,
  resetPassword,
} from './authApi'

const user = { email: 'org@example.com', id: 1 }
const credentials = { email: user.email, password: 'secret-123' }

describe('authApi', () => {
  beforeEach(async () => {
    mockApi().on('GET', '/api/auth/me', apiError(401, 'Нужно войти'))
    await refreshCurrentUser()
  })

  it('запрашивает текущего пользователя один раз', async () => {
    const api = mockApi().on('GET', '/api/auth/me', json(user))

    await expect(refreshCurrentUser()).resolves.toEqual(user)
    await expect(getCurrentUser()).resolves.toEqual(user)

    expect(api.calls).toHaveLength(1)
  })

  it('без сессии отдаёт null', async () => {
    await expect(getCurrentUser()).resolves.toBeNull()
  })

  it('после сетевой ошибки спрашивает сервер заново', async () => {
    mockApi().on('GET', '/api/auth/me', apiError(500, 'Сервер упал'))
    await expect(refreshCurrentUser()).rejects.toThrow('Сервер упал')

    mockApi().on('GET', '/api/auth/me', json(user))
    await expect(getCurrentUser()).resolves.toEqual(user)
  })

  it('вход, регистрация и сброс пароля запоминают пользователя', async () => {
    const api = mockApi()
      .on('POST', '/api/auth/login', json(user))
      .on('POST', '/api/auth/register', json(user, 201))
      .on('POST', '/api/auth/reset-password', json(user))
      .on('POST', '/api/auth/logout', noContent())

    await expect(login(credentials)).resolves.toEqual(user)
    await expect(getCurrentUser()).resolves.toEqual(user)
    await logout()
    await expect(getCurrentUser()).resolves.toBeNull()
    await expect(register(credentials)).resolves.toEqual(user)
    await expect(getCurrentUser()).resolves.toEqual(user)
    await logout()
    await expect(resetPassword('token', 'new-secret')).resolves.toEqual(user)
    await expect(getCurrentUser()).resolves.toEqual(user)

    expect(api.requests('POST', '/api/auth/login')[0].body).toEqual(credentials)
    expect(api.requests('POST', '/api/auth/reset-password')[0].body).toEqual({
      password: 'new-secret',
      token: 'token',
    })
    expect(api.requests('GET', '/api/auth/me')).toHaveLength(0)
  })

  it('просит письмо для сброса пароля', async () => {
    const api = mockApi().on('POST', '/api/auth/forgot-password', noContent())

    await requestPasswordReset('org@example.com')

    expect(api.calls[0].body).toEqual({ email: 'org@example.com' })
  })
})
