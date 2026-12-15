import { describe, expect, it } from 'vitest'
import { apiError, json, mockApi, noContent } from '../../test/http'
import { ApiError, apiRequest } from './apiClient'
import { getErrorMessage } from './getErrorMessage'

describe('apiRequest', () => {
  it('отправляет JSON с cookie и возвращает ответ', async () => {
    const api = mockApi().on('POST', '/api/items', json({ id: 1 }))

    const result = await apiRequest<{ id: number }>('/api/items', {
      body: JSON.stringify({ name: 'x' }),
      method: 'POST',
    })

    expect(result).toEqual({ id: 1 })
    const [call] = api.calls
    expect(call.credentials).toBe('include')
    expect(call.headers.get('Content-Type')).toBe('application/json')
    expect(call.body).toEqual({ name: 'x' })
  })

  it('не трогает заданный Content-Type и запрос без тела', async () => {
    const api = mockApi()
      .on('POST', '/api/file', json({}))
      .on('GET', '/api/list', json([]))

    await apiRequest('/api/file', { body: new Blob(['png']), headers: { 'Content-Type': 'image/png' }, method: 'POST' })
    await apiRequest('/api/list')

    expect(api.calls[0].headers.get('Content-Type')).toBe('image/png')
    expect(api.calls[1].headers.has('Content-Type')).toBe(false)
  })

  it('возвращает undefined на 204', async () => {
    mockApi().on('DELETE', '/api/items/1', noContent())

    await expect(apiRequest('/api/items/1', { method: 'DELETE' })).resolves.toBeUndefined()
  })

  it('превращает ошибку сервера в ApiError с кодом и деталями', async () => {
    const details = [{ field: 'body.email', message: 'bad' }]
    mockApi().on('POST', '/api/x', json({ code: 'validation_error', details, message: 'Плохо' }, 422))

    const request = apiRequest('/api/x', { method: 'POST' })

    await expect(request).rejects.toBeInstanceOf(ApiError)
    await expect(request).rejects.toMatchObject({ code: 'validation_error', details, message: 'Плохо', name: 'ApiError', status: 422 })
  })

  it('понимает ответ без JSON', async () => {
    mockApi().on('GET', '/api/x', new Response('<html>', { status: 502 }))

    await expect(apiRequest('/api/x')).rejects.toMatchObject({
      code: 'request_failed',
      message: 'Не удалось выполнить запрос',
      status: 502,
    })
  })
})

describe('getErrorMessage', () => {
  it('берёт текст из ответа сервера', () => {
    expect(getErrorMessage(new ApiError(409, { message: 'Сбор закрыт' }))).toBe('Сбор закрыт')
  })

  it('для сетевой ошибки говорит о связи с сервером', async () => {
    mockApi().on('GET', '/api/x', apiError(500, 'x'))

    expect(getErrorMessage(new TypeError('Failed to fetch'))).toBe(
      'Не удалось связаться с сервером. Попробуйте ещё раз.',
    )
    await expect(apiRequest('/api/x')).rejects.toThrow('x')
  })
})
