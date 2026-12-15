import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router-dom'
import { vi } from 'vitest'
import { AuthContext } from '../features/auth/model/AuthContext'
import type { AuthState } from '../features/auth/model/auth.types'
import { CurrentLocation } from './CurrentLocation'

export const organizer = { email: 'org@example.com', id: 1 }

export function fakeAuth(state?: AuthState) {
  return {
    state: state ?? { status: 'authenticated', user: organizer },
    login: vi.fn(() => Promise.resolve()),
    logout: vi.fn(() => Promise.resolve()),
    refresh: vi.fn(() => Promise.resolve()),
    register: vi.fn(() => Promise.resolve()),
    resetPassword: vi.fn(() => Promise.resolve()),
  }
}

export type FakeAuth = ReturnType<typeof fakeAuth>

interface Options {
  auth?: FakeAuth
  path?: string
  routes?: RouteObject[]
  state?: unknown
  url?: string
}

// Страница внутри роутера в памяти; любой другой адрес показывает себя в data-testid="location".
export function renderRoute(element: ReactElement, options: Options = {}) {
  const { auth = fakeAuth(), path = '/', routes = [], state, url = path } = options
  const router = createMemoryRouter(
    [{ element, path }, ...routes, { element: <CurrentLocation />, path: '*' }],
    { initialEntries: [{ pathname: url.split('?')[0], search: url.includes('?') ? `?${url.split('?')[1]}` : '', state }] },
  )
  const user = userEvent.setup()
  const view = render(
    <AuthContext value={auth}>
      <RouterProvider router={router} />
    </AuthContext>,
  )
  return { ...view, auth, router, user }
}
