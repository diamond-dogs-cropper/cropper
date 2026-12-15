import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { createMemoryRouter, Link, RouterProvider, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { refreshCurrentUser } from '../features/auth/api/authApi'
import { AuthContext } from '../features/auth/model/AuthContext'
import { useAuth } from '../features/auth/model/useAuth'
import { getTemplates, getTemplatesSnapshot } from '../features/templates/api/templatesApi'
import { RouteErrorPage } from '../pages/route-error/ui/RouteErrorPage'
import { makeTemplate } from '../test/factories'
import { apiError, deferred, json, mockApi, noContent } from '../test/http'
import { fakeAuth, organizer, renderRoute, type FakeAuth } from '../test/render'
import { App } from './App'
import { AppLayout } from './layouts/AppLayout'
import { RootLayout } from './layouts/RootLayout'
import { AuthProvider } from './providers/AuthProvider'
import { AuthStateFallback } from './router/guards/AuthStateFallback'
import { GuestOnly } from './router/guards/GuestOnly'
import { RequireAuth } from './router/guards/RequireAuth'
import { router } from './router/router'
import { getSimilarTemplatePath, getTemplatePath } from './router/routePaths'

const credentials = { email: organizer.email, password: 'secret-123' }

function AuthProbe() {
  const auth = useAuth()
  return (
    <>
      <p data-testid="status">{auth.state.status}{auth.state.user ? `:${auth.state.user.email}` : ''}</p>
      <button onClick={() => void auth.login(credentials)} type="button">login</button>
      <button onClick={() => void auth.register(credentials)} type="button">register</button>
      <button onClick={() => void auth.resetPassword('token', 'new-secret')} type="button">reset</button>
      <button onClick={() => void auth.logout()} type="button">logout</button>
      <button onClick={() => void auth.refresh()} type="button">refresh</button>
    </>
  )
}

async function resetSession(user: typeof organizer | null) {
  mockApi().on('GET', '/api/auth/me', user ? json(user) : apiError(401, 'Нужно войти'))
  await refreshCurrentUser()
}

describe('AuthProvider', () => {
  beforeEach(async () => {
    await resetSession(null)
  })

  it('узнаёт гостя и пускает после входа, регистрации и сброса пароля', async () => {
    const user = userEvent.setup()
    mockApi()
      .on('GET', '/api/templates', json([makeTemplate()]))
      .on('POST', '/api/auth/login', json(organizer))
      .on('POST', '/api/auth/register', json(organizer, 201))
      .on('POST', '/api/auth/reset-password', json(organizer))
      .on('POST', '/api/auth/logout', noContent())
    await getTemplates()
    render(<AuthProvider><AuthProbe /></AuthProvider>)

    await waitFor(() => { expect(screen.getByTestId('status')).toHaveTextContent('guest') })
    for (const action of ['login', 'logout', 'register', 'logout', 'reset']) {
      await user.click(screen.getByRole('button', { name: action }))
      const expected = action === 'logout' ? 'guest' : `authenticated:${organizer.email}`
      await waitFor(() => { expect(screen.getByTestId('status')).toHaveTextContent(expected) })
    }
    expect(getTemplatesSnapshot()).toBeNull()
  })

  it('показывает ошибку сервера и проверяет сессию заново', async () => {
    const user = userEvent.setup()
    mockApi().on('GET', '/api/auth/me', apiError(500, 'Упал'))
    await refreshCurrentUser().catch(() => null)
    render(<AuthProvider><AuthProbe /></AuthProvider>)
    await waitFor(() => { expect(screen.getByTestId('status')).toHaveTextContent('error') })

    mockApi().on('GET', '/api/auth/me', json(organizer))
    await user.click(screen.getByRole('button', { name: 'refresh' }))
    await waitFor(() => { expect(screen.getByTestId('status')).toHaveTextContent('authenticated') })

    mockApi().on('GET', '/api/auth/me', apiError(503, 'Нет'))
    await user.click(screen.getByRole('button', { name: 'refresh' }))
    await waitFor(() => { expect(screen.getByTestId('status')).toHaveTextContent('error') })
  })

  it('не обновляет состояние после размонтирования', async () => {
    const answer = deferred()
    mockApi().on('GET', '/api/auth/me', () => answer.promise)
    void refreshCurrentUser().catch(() => null)
    const first = render(<AuthProvider><AuthProbe /></AuthProvider>)
    first.unmount()
    await act(() => answer.settle(apiError(500, 'Упал')))
    expect(first.container).toBeEmptyDOMElement()

    await resetSession(null)
    const second = render(<AuthProvider><AuthProbe /></AuthProvider>)
    second.unmount()
    await act(() => Promise.resolve())
    expect(second.container).toBeEmptyDOMElement()
  })

  it('useAuth без провайдера падает с понятной ошибкой', () => {
    vi.spyOn(console, 'error').mockImplementation(vi.fn())

    expect(() => renderHook(() => useAuth())).toThrow('useAuth must be used inside AuthProvider')
  })
})

describe('AuthStateFallback', () => {
  it.each([
    ['/templates', 'Загружаем шаблоны…'],
    ['/templates/abc', 'Загружаем шаблон…'],
    ['/login', 'Проверяем сессию'],
  ])('пока проверяется сессия на %s показывает «%s»', (url, text) => {
    renderRoute(<AuthStateFallback />, { auth: fakeAuth({ status: 'loading', user: null }), path: '*', url })

    expect(screen.getByText(text)).toBeInTheDocument()
  })

  it('при ошибке предлагает повторить', async () => {
    const { auth, user } = renderRoute(<AuthStateFallback />, { auth: fakeAuth({ status: 'error', user: null }) })

    expect(screen.getByRole('alert')).toHaveTextContent('Сервер недоступен')
    await user.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(auth.refresh).toHaveBeenCalled()
  })
})

function guarded(status: 'loading' | 'guest' | 'authenticated') {
  return fakeAuth(status === 'authenticated' ? { status, user: organizer } : { status, user: null })
}

describe('гарды', () => {
  it('GuestOnly пускает гостя и уводит вошедшего на безопасный адрес', async () => {
    const children = [{ element: <p>Форма входа</p>, path: '/login' }]
    const page = (auth: FakeAuth, url: string) => {
      const memory = createMemoryRouter(
        [{ children, element: <GuestOnly /> }, { element: <p>Мои шаблоны</p>, path: '/templates' }, { element: <p>Шаблон</p>, path: '/templates/a' }],
        { initialEntries: [url] },
      )
      return render(<AuthContextProvider auth={auth}><RouterProvider router={memory} /></AuthContextProvider>)
    }

    const first = page(guarded('guest'), '/login')
    expect(screen.getByText('Форма входа')).toBeInTheDocument()
    first.unmount()
    const second = page(guarded('authenticated'), '/login?from=%2Ftemplates%2Fa')
    await waitFor(() => { expect(screen.getByText('Шаблон')).toBeInTheDocument() })
    second.unmount()
    page(guarded('loading'), '/login')
    expect(screen.getByText('Проверяем сессию')).toBeInTheDocument()
  })

  it('RequireAuth уводит гостя на вход с адресом возврата', async () => {
    const page = (auth: FakeAuth) => {
      const memory = createMemoryRouter(
        [
          { children: [{ element: <p>Кабинет</p>, path: '/templates/a' }], element: <RequireAuth /> },
          { element: <LocationText />, path: '/login' },
        ],
        { initialEntries: ['/templates/a?tab=1'] },
      )
      return render(<AuthContextProvider auth={auth}><RouterProvider router={memory} /></AuthContextProvider>)
    }

    const guest = page(guarded('guest'))
    await waitFor(() => { expect(screen.getByText('/login?from=%2Ftemplates%2Fa%3Ftab%3D1')).toBeInTheDocument() })
    guest.unmount()
    const signed = page(guarded('authenticated'))
    expect(screen.getByText('Кабинет')).toBeInTheDocument()
    signed.unmount()
    page(guarded('loading'))
    expect(screen.getByText('Загружаем шаблон…')).toBeInTheDocument()
  })
})

describe('AppLayout', () => {
  it('показывает почту и выходит', async () => {
    const { auth, user } = renderRoute(<AppLayout />)

    expect(screen.getByText(organizer.email)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Выйти' }))
    expect(auth.logout).toHaveBeenCalled()
  })

  it('показывает ошибку выхода и снова даёт нажать кнопку', async () => {
    const auth = fakeAuth()
    auth.logout.mockRejectedValue(new Error('offline'))
    const { user } = renderRoute(<AppLayout />, { auth })

    await user.click(screen.getByRole('button', { name: 'Выйти' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось связаться с сервером')
    expect(screen.getByRole('button', { name: 'Выйти' })).toBeEnabled()
  })

  it('пока выходит, блокирует кнопку; без пользователя почты нет', async () => {
    const auth = fakeAuth({ status: 'guest', user: null })
    auth.logout.mockReturnValue(deferred<undefined>().promise)
    const { user } = renderRoute(<AppLayout />, { auth })

    await user.click(screen.getByRole('button', { name: 'Выйти' }))

    expect(screen.getByRole('button', { name: 'Выходим…' })).toBeDisabled()
  })
})

describe('RootLayout', () => {
  it('показывает полосу загрузки, пока грузится следующая страница', async () => {
    const user = userEvent.setup()
    const gate = deferred<null>()
    const memory = createMemoryRouter([
      {
        children: [
          { element: <Link to="/slow">Дальше</Link>, index: true },
          { element: <p>Готово</p>, loader: () => gate.promise, path: 'slow' },
        ],
        element: <RootLayout />,
        path: '/',
      },
    ])
    render(<RouterProvider router={memory} />)

    await user.click(screen.getByRole('link', { name: 'Дальше' }))
    expect(document.querySelector('.navigation-progress--active')).toBeInTheDocument()
    expect(screen.getByText('Загрузка страницы')).toBeInTheDocument()
    await act(() => gate.settle(null))

    expect(await screen.findByText('Готово')).toBeInTheDocument()
    expect(document.querySelector('.navigation-progress--active')).not.toBeInTheDocument()
  })
})

describe('RouteErrorPage', () => {
  it('показывает статус ошибки маршрута или общий текст', async () => {
    vi.spyOn(console, 'error').mockImplementation(vi.fn())
    vi.spyOn(console, 'warn').mockImplementation(vi.fn())
    const responseRouter = createMemoryRouter(
      [{ children: [{ element: <p>Главная</p>, index: true }], errorElement: <RouteErrorPage />, path: '/' }],
      { initialEntries: ['/missing'] },
    )
    const first = render(<RouterProvider router={responseRouter} />)
    expect(await screen.findByText('404 Not Found')).toBeInTheDocument()
    first.unmount()

    const errorRouter = createMemoryRouter([
      { errorElement: <RouteErrorPage />, loader: () => { throw new Error('boom') }, path: '/' },
    ])
    render(<RouterProvider router={errorRouter} />)
    expect(await screen.findByText('Не удалось открыть страницу.')).toBeInTheDocument()
  })
})

describe('маршруты приложения', () => {
  it('пока грузится первая страница, сообщают о загрузке', () => {
    render(router.routes[0].hydrateFallbackElement)

    expect(screen.getByText('Загрузка страницы')).toHaveClass('visually-hidden')
  })

  it('строят адреса шаблонов', () => {
    expect(getTemplatePath('a')).toBe('/templates/a')
    expect(getSimilarTemplatePath('a')).toBe('/templates/new?from=a')
  })

  it('открывают все страницы и ставят заголовки', async () => {
    await resetSession(null)
    mockApi()
      .on('GET', '/api/auth/me', apiError(401, 'Нужно войти'))
      .on('GET', /^\/api\/public\/templates\/abc/, json({ ...makeTemplate({ id: 'abc' }), recipient: null }))
    const guestApp = render(<App />)

    const visit = async (url: string, title: string, text: string) => {
      await act(() => router.navigate(url))
      await waitFor(() => { expect(document.title).toBe(title) })
      expect(await screen.findByText(text, {}, { timeout: 3000 })).toBeInTheDocument()
    }

    await visit('/', 'Cropper — подготовка логотипов', 'Логотипы разные. Формат — единый.')
    await visit('/guide', 'Инструкция — Cropper', 'Готовы попробовать?')
    await visit('/login', 'Вход — Cropper', 'Войдите в аккаунт')
    await visit('/register', 'Регистрация — Cropper', 'Создайте аккаунт')
    await visit('/forgot-password', 'Восстановление пароля — Cropper', 'Восстановление пароля')
    await visit('/reset-password/token', 'Новый пароль — Cropper', 'Сохранить и войти')
    await visit('/t/abc', 'Подготовка логотипа — Cropper', 'Перетащите сюда логотип')
    await visit('/missing', 'Страница не найдена — Cropper', 'Страница не найдена')
    await visit('/templates', 'Вход — Cropper', 'Войдите в аккаунт')

    guestApp.unmount()
    await resetSession(organizer)
    render(<App />)
    mockApi()
      .on('GET', '/api/auth/me', json(organizer))
      .on('GET', '/api/templates', json([]))
      .on('GET', '/api/templates/abc', json(makeTemplate({ id: 'abc', name: 'Шаблон abc' })))
      .on('GET', '/api/templates/abc/logos', json([]))
      .on('GET', '/api/templates/abc/recipients', json([]))
    await act(() => router.navigate('/login'))
    await waitFor(() => { expect(document.title).toBe('Мои шаблоны — Cropper') })
    await visit('/templates/new', 'Новый шаблон — Cropper', 'Новый шаблон')
    await visit('/templates/new?from=abc', 'Похожий шаблон — Cropper', 'Похожий шаблон')
    await visit('/templates/abc', 'Шаблон — Cropper', 'Шаблон abc')
  })
})

function LocationText() {
  const location = useLocation()
  return <p>{`${location.pathname}${location.search}`}</p>
}

function AuthContextProvider({ auth, children }: Readonly<{ auth: FakeAuth; children: ReactNode }>) {
  return <AuthContext value={auth}>{children}</AuthContext>
}
