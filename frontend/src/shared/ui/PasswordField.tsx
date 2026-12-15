import { useState } from 'react'

interface PasswordFieldProps {
  autoComplete: 'current-password' | 'new-password'
  hint?: string
  id: string
  label: string
  name: string
}

export function PasswordField({
  autoComplete,
  hint,
  id,
  label,
  name,
}: Readonly<PasswordFieldProps>) {
  const [isVisible, setIsVisible] = useState(false)

  // Кнопка и подсказка стоят вне <label>, иначе они попадают в имя поля для скринридера.
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>{label}</label>
      <span className="password-input">
        <input
          aria-describedby={hint ? `${id}-hint` : undefined}
          autoComplete={autoComplete}
          id={id}
          maxLength={128}
          minLength={8}
          name={name}
          placeholder="••••••••••••"
          required
          type={isVisible ? 'text' : 'password'}
        />
        <button
          aria-label={isVisible ? 'Скрыть пароль' : 'Показать пароль'}
          onClick={() => { setIsVisible(value => !value) }}
          type="button"
        >
          {isVisible ? 'Скрыть' : 'Показать'}
        </button>
      </span>
      {hint ? <span className="field__hint" id={`${id}-hint`}>{hint}</span> : null}
    </div>
  )
}
