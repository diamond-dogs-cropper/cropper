import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ApiError } from '../shared/api/apiClient'
import { apiError, deferred, mockApi, noContent } from '../test/http'
import { fakeAuth, renderRoute } from '../test/render'
import { Component as ForgotPasswordPage } from './forgot-password/ui/ForgotPasswordPage'
import { Component as GuidePage } from './guide/ui/GuidePage'
import { Component as HomePage } from './home/ui/HomePage'
import { Component as LoginPage } from './login/ui/LoginPage'
import { Component as NotFoundPage } from './not-found/ui/NotFoundPage'
import { Component as RegisterPage } from './register/ui/RegisterPage'
import { Component as ResetPasswordPage } from './reset-password/ui/ResetPasswordPage'

const guest = () => fakeAuth({ status: 'guest', user: null })

describe('вход', () => {
  it('входит и возвращает на страницу из from', async () => {
    const { auth, user } = renderRoute(<LoginPage />, { auth: guest(), path: '/login', url: '/login?from=%2Ftemplates%2Fa' })

    await user.type(screen.getByLabelText('Электронная почта'), 'org@example.com')
    await user.type(screen.getByLabelText('Пароль'), 'secret-123')
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    expect(auth.login).toHaveBeenCalledWith({ email: 'org@example.com', password: 'secret-123' })
    expect(await screen.findByTestId('location')).toHaveTextContent('/templates/a')
  })

  it('показывает ошибку входа и не шлёт форму дважды', async () => {
    const auth = guest()
    auth.login.mockRejectedValueOnce(new ApiError(401, { message: 'Неверная почта или пароль' }))
    const { user } = renderRoute(<LoginPage />, { auth, path: '/login' })

    await user.type(screen.getByLabelText('Электронная почта'), 'org@example.com')
    await user.type(screen.getByLabelText('Пароль'), 'secret-123')
    await user.click(screen.getByRole('button', { name: 'Войти' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Неверная почта или пароль')

    auth.login.mockReturnValue(deferred<undefined>().promise)
    await user.click(screen.getByRole('button', { name: 'Войти' }))
    expect(screen.getByRole('button', { name: 'Входим…' })).toBeDisabled()
    screen.getByRole<HTMLButtonElement>('button', { name: 'Входим…' }).form?.requestSubmit()
    expect(auth.login).toHaveBeenCalledTimes(2)
  })
})

type User = ReturnType<typeof renderRoute>['user']

async function fillRegistration(user: User, password: string, repeat: string) {
  await user.type(screen.getByLabelText('Электронная почта'), 'org@example.com')
  await user.type(screen.getByLabelText('Пароль'), password)
  await user.type(screen.getByLabelText('Повторите пароль'), repeat)
  await user.click(screen.getByRole('button', { name: 'Создать аккаунт' }))
}

async function fillNewPassword(user: User, password: string, repeat: string) {
  await user.type(screen.getByLabelText('Новый пароль', { selector: 'input' }), password)
  await user.type(screen.getByLabelText('Повторите пароль'), repeat)
  await user.click(screen.getByRole('button', { name: 'Сохранить и войти' }))
}

describe('регистрация', () => {
  it('создаёт аккаунт и открывает кабинет', async () => {
    const { auth, user } = renderRoute(<RegisterPage />, { auth: guest(), path: '/register' })

    await fillRegistration(user, 'secret-123', 'secret-123')

    expect(auth.register).toHaveBeenCalledWith({ email: 'org@example.com', password: 'secret-123' })
    expect(await screen.findByTestId('location')).toHaveTextContent('/templates')
  })

  it('проверяет повтор пароля и показывает ошибку сервера', async () => {
    const auth = guest()
    auth.register.mockRejectedValueOnce(new ApiError(409, { message: 'Пользователь с такой почтой уже есть' }))
    const { user } = renderRoute(<RegisterPage />, { auth, path: '/register' })

    await fillRegistration(user, 'secret-123', 'secret-124')
    expect(screen.getByRole('alert')).toHaveTextContent('Пароли не совпадают')
    expect(auth.register).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('Повторите пароль'), '{Backspace}3')
    await user.click(screen.getByRole('button', { name: 'Создать аккаунт' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Пользователь с такой почтой уже есть')

    auth.register.mockReturnValue(deferred<undefined>().promise)
    await user.click(screen.getByRole('button', { name: 'Создать аккаунт' }))
    screen.getByRole<HTMLButtonElement>('button', { name: 'Создаём аккаунт…' }).form?.requestSubmit()
    expect(auth.register).toHaveBeenCalledTimes(2)
  })
})

describe('восстановление пароля', () => {
  it('просит письмо и говорит, куда оно ушло', async () => {
    const api = mockApi().on('POST', '/api/auth/forgot-password', noContent())
    const { user } = renderRoute(<ForgotPasswordPage />, { auth: guest() })

    await user.type(screen.getByLabelText('Электронная почта'), 'org@example.com')
    await user.click(screen.getByRole('button', { name: 'Прислать ссылку' }))

    expect(await screen.findByText(/мы отправили на неё письмо со ссылкой/u)).toHaveTextContent('org@example.com')
    expect(api.calls[0].body).toEqual({ email: 'org@example.com' })
  })

  it('показывает ошибку и не шлёт запрос дважды', async () => {
    const api = mockApi().on('POST', '/api/auth/forgot-password', apiError(422, 'Некорректные данные запроса'))
    const { user } = renderRoute(<ForgotPasswordPage />, { auth: guest() })

    await user.type(screen.getByLabelText('Электронная почта'), 'org@example.com')
    await user.click(screen.getByRole('button', { name: 'Прислать ссылку' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Некорректные данные запроса')

    mockApi().on('POST', '/api/auth/forgot-password', () => deferred().promise)
    await user.click(screen.getByRole('button', { name: 'Прислать ссылку' }))
    screen.getByRole<HTMLButtonElement>('button', { name: 'Отправляем…' }).form?.requestSubmit()
    expect(api.calls).toHaveLength(1)
  })
})

describe('новый пароль', () => {
  it('сохраняет пароль по токену из ссылки и входит', async () => {
    const { auth, user } = renderRoute(<ResetPasswordPage />, { path: '/reset-password/:token', url: '/reset-password/tok' })

    await fillNewPassword(user, 'new-secret', 'new-secret')

    expect(auth.resetPassword).toHaveBeenCalledWith('tok', 'new-secret')
    expect(await screen.findByTestId('location')).toHaveTextContent('/templates')
  })

  it('проверяет повтор, показывает ошибку ссылки и не шлёт дважды', async () => {
    const auth = fakeAuth()
    auth.resetPassword.mockRejectedValueOnce(new ApiError(400, { message: 'Ссылка устарела или уже использована' }))
    const { user } = renderRoute(<ResetPasswordPage />, { auth })

    await fillNewPassword(user, 'new-secret', 'other-secret')
    expect(screen.getByRole('alert')).toHaveTextContent('Пароли не совпадают')

    await user.clear(screen.getByLabelText('Повторите пароль'))
    await user.type(screen.getByLabelText('Повторите пароль'), 'new-secret')
    await user.click(screen.getByRole('button', { name: 'Сохранить и войти' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ссылка устарела или уже использована')
    expect(auth.resetPassword).toHaveBeenCalledWith('', 'new-secret')

    auth.resetPassword.mockReturnValue(deferred<undefined>().promise)
    await user.click(screen.getByRole('button', { name: 'Сохранить и войти' }))
    screen.getByRole<HTMLButtonElement>('button', { name: 'Сохраняем…' }).form?.requestSubmit()
    expect(auth.resetPassword).toHaveBeenCalledTimes(2)
  })
})

describe('публичные страницы', () => {
  it('главная ведёт к созданию шаблона и инструкции', async () => {
    const { user } = renderRoute(<HomePage />)

    expect(screen.getAllByRole('link', { name: 'Создать шаблон' })).toHaveLength(2)
    await user.click(screen.getByRole('link', { name: 'Как подготовить логотип' }))
    expect(screen.getByTestId('location')).toHaveTextContent('/guide#company')
  })

  it('инструкция показывает главы и вопросы', () => {
    renderRoute(<GuidePage />)

    expect(screen.getByRole('heading', { name: 'Готовы попробовать?' })).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(document.querySelectorAll('svg, figure').length).toBeGreaterThan(5)
  })

  it('страница 404 ведёт на главную', async () => {
    const { user } = renderRoute(<NotFoundPage />, { path: '/missing', url: '/missing' })

    await user.click(screen.getByRole('link', { name: 'На главную' }))
    expect(screen.getByTestId('location')).toHaveTextContent('/')
  })
})
