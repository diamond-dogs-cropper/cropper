import { useState, type SubmitEvent } from 'react'
import { Link } from 'react-router-dom'
import { routePaths } from '../../../app/router/routePaths'
import { requestPasswordReset } from '../../../features/auth/api/authApi'
import { getAuthErrorMessage } from '../../../features/auth/lib/authError'
import { readField } from '../../../features/auth/lib/readField'

export function Component() {
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isPending, setIsPending] = useState(false)

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isPending) {
      return
    }

    setError(null)
    setIsPending(true)
    const email = readField(new FormData(event.currentTarget), 'email').trim()

    try {
      await requestPasswordReset(email)
      setSentTo(email)
    } catch (requestError) {
      setError(getAuthErrorMessage(requestError))
    } finally {
      setIsPending(false)
    }
  }

  return (
    <section className="auth-page" aria-labelledby="forgot-title">
      <div className="auth-card">
        <h1 id="forgot-title">Восстановление пароля</h1>
        {sentTo ? (
          <output className="auth-card__success">
            Если аккаунт с почтой <b>{sentTo}</b> есть, мы отправили на неё письмо со ссылкой.
            Ссылка действует один час. Письма нет? Проверьте папку «Спам».
          </output>
        ) : (
          <>
            <p className="auth-card__lead">
              Укажите почту аккаунта, и мы пришлём ссылку, чтобы задать новый пароль.
            </p>
            <form className="auth-form" onSubmit={event => void handleSubmit(event)}>
              <label className="field" htmlFor="forgot-email">
                <span className="field__label">Электронная почта</span>
                <input
                  autoComplete="email"
                  id="forgot-email"
                  name="email"
                  placeholder="name@company.ru"
                  required
                  type="email"
                />
              </label>
              {error ? <p className="form-error" role="alert">{error}</p> : null}
              <button className="primary-button" disabled={isPending} type="submit">
                {isPending ? 'Отправляем…' : 'Прислать ссылку'}
              </button>
            </form>
          </>
        )}
        <p className="auth-card__switch">
          Вспомнили пароль? <Link to={routePaths.login} viewTransition>Войти</Link>
        </p>
      </div>
    </section>
  )
}
