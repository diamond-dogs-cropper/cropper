import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiError, mockApi } from './test/http'

describe('main', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('монтирует приложение в #root', async () => {
    mockApi().on('GET', '/api/auth/me', apiError(401, 'Нужно войти'))
    document.body.innerHTML = '<div id="root"></div>'

    await import('./main')

    expect(await screen.findByText('Логотипы разные. Формат — единый.')).toBeInTheDocument()
  })

  it('без #root сообщает, чего не хватает', async () => {
    document.body.innerHTML = ''

    await expect(import('./main')).rejects.toThrow('В index.html нет элемента #root')
  })
})
