import { useState, type SubmitEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { routePaths } from '../../../app/router/routePaths'
import { getAuthErrorMessage } from '../../../features/auth/lib/authError'
import { readField } from '../../../features/auth/lib/readField'
import { useAuth } from '../../../features/auth/model/useAuth'
import { PasswordField } from '../../../shared/ui/PasswordField'

export function Component() {
  const { token = '' } = useParams()
  const { resetPassword } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const [isPending, setIsPending] = useState(false)

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isPending) {
      return
    }

    setError(null)
    const formData = new FormData(event.currentTarget)
    const password = readField(formData, 'password')

    if (password !== readField(formData, 'passwordConfirmation')) {
      setError('Пароли не совпадают')
      return
    }

    setIsPending(true)

    try {
      await resetPassword(token, password)
      void navigate(routePaths.templates, { replace: true, viewTransition: true })
    } catch (resetError) {
      setError(getAuthErrorMessage(resetError))
      setIsPending(false)
    }
  }

  return (
    <section className="auth-page" aria-labelledby="reset-title">
      <div className="auth-card">
        <h1 id="reset-title">Новый пароль</h1>
        <p className="auth-card__lead">
          Придумайте новый пароль. После сохранения вы войдёте в аккаунт, а на других устройствах
          нужно будет войти заново.
        </p>
        <form className="auth-form" onSubmit={event => void handleSubmit(event)}>
          <PasswordField
            autoComplete="new-password"
            hint="Минимум 8 символов."
            id="reset-password"
            label="Новый пароль"
            name="password"
          />
          <PasswordField
            autoComplete="new-password"
            id="reset-password-confirmation"
            label="Повторите пароль"
            name="passwordConfirmation"
          />
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <button className="primary-button" disabled={isPending} type="submit">
            {isPending ? 'Сохраняем…' : 'Сохранить и войти'}
          </button>
        </form>
        <p className="auth-card__switch">
          Ссылка устарела? <Link to={routePaths.forgotPassword} viewTransition>Запросить новую</Link>
        </p>
      </div>
    </section>
  )
}
