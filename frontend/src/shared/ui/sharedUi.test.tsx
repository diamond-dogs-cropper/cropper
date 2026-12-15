import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderRoute } from '../../test/render'
import { SiteHeader } from '../../widgets/site-header/ui/SiteHeader'
import { Brand } from './Brand'
import { ButtonLink } from './ButtonLink'
import { useConfirm, type ConfirmOptions } from './ConfirmDialog'
import { Dialog } from './Dialog'
import { FormField } from './FormField'
import { getErrorProps } from './getErrorProps'
import { IconButton } from './IconButton'
import * as icons from './icons'
import { Menu } from './Menu'
import { TemplatePageSkeleton, TemplatesPageSkeleton } from './PageSkeletons'
import { PasswordField } from './PasswordField'
import { SearchField } from './SearchField'
import { SegmentedControl } from './SegmentedControl'

describe('простые компоненты', () => {
  it('Brand показывает подпись и знак', () => {
    const { container } = render(<><Brand label="Cropper" /><Brand label="С знаком" withMark /></>)

    expect(screen.getByText('Cropper')).toBeInTheDocument()
    expect(container.querySelectorAll('.brand__mark')).toHaveLength(1)
  })

  it('ButtonLink собирает классы', () => {
    renderRoute(
      <>
        <ButtonLink to="/a">Обычная</ButtonLink>
        <ButtonLink className="extra" size="large" to="/b" viewTransition={false}>Большая</ButtonLink>
      </>,
    )

    expect(screen.getByRole('link', { name: 'Обычная' })).toHaveClass('button-link')
    expect(screen.getByRole('link', { name: 'Большая' })).toHaveClass('button-link', 'button-link--large', 'extra')
  })

  it('FormField показывает ошибку вместо подсказки', () => {
    const { rerender } = render(
      <FormField hint="Подсказка" htmlFor="f" label="Поле"><input id="f" /></FormField>,
    )
    expect(screen.getByText('Подсказка')).toBeInTheDocument()
    expect(screen.getByLabelText('Поле')).toBeInTheDocument()

    rerender(<FormField error="Ошибка" hint="Подсказка" htmlFor="f" label="Поле"><input id="f" /></FormField>)
    expect(screen.getByRole('alert')).toHaveTextContent('Ошибка')
    expect(screen.queryByText('Подсказка')).not.toBeInTheDocument()
  })

  it('getErrorProps связывает поле с ошибкой', () => {
    expect(getErrorProps('name')).toEqual({})
    expect(getErrorProps('name', 'Ошибка')).toEqual({ 'aria-describedby': 'name-error', 'aria-invalid': true })
  })

  it('IconButton подписывается и красится', () => {
    render(<><IconButton label="Удалить" tone="danger" /><IconButton className="x" label="Ещё" type="submit" /></>)

    expect(screen.getByRole('button', { name: 'Удалить' })).toHaveClass('icon-button', 'icon-button--danger')
    expect(screen.getByRole('button', { name: 'Ещё' })).toHaveAttribute('type', 'submit')
  })

  it('все иконки рисуются', () => {
    const { container } = render(<>{Object.values(icons).map(Icon => <Icon key={Icon.name} />)}</>)

    expect(container.querySelectorAll('svg')).toHaveLength(Object.keys(icons).length)
  })

  it('скелетоны объявляют загрузку', () => {
    render(<><TemplatesPageSkeleton /><TemplatePageSkeleton /></>)

    expect(screen.getByText('Загружаем шаблоны…')).toBeInTheDocument()
    expect(screen.getByText('Загружаем шаблон…')).toBeInTheDocument()
  })

  it('SiteHeader показывает навигацию только с действием', () => {
    const { unmount } = renderRoute(<SiteHeader />)
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    unmount()

    renderRoute(<SiteHeader action={<span>Войти</span>} brandLabel="Бренд" withMark />)
    expect(screen.getByRole('navigation')).toHaveTextContent('Войти')
    expect(screen.getByRole('link', { name: 'На главную' })).toHaveTextContent('Бренд')
  })
})

describe('поля ввода', () => {
  it('PasswordField показывает и прячет пароль, а имя поля — только подпись', async () => {
    const user = userEvent.setup()
    render(<PasswordField autoComplete="new-password" hint="Минимум 8" id="p" label="Пароль" name="password" />)
    const input = screen.getByLabelText('Пароль')

    expect(input).toHaveAttribute('type', 'password')
    await user.click(screen.getByRole('button', { name: 'Показать пароль' }))
    expect(input).toHaveAttribute('type', 'text')
    await user.click(screen.getByRole('button', { name: 'Скрыть пароль' }))
    expect(input).toHaveAttribute('type', 'password')
    expect(input).toHaveAccessibleName('Пароль')
    expect(input).toHaveAccessibleDescription('Минимум 8')
  })

  it('SearchField меняет запрос и очищает его по Escape', async () => {
    const user = userEvent.setup()
    function Search() {
      const [value, setValue] = useState('')
      return <SearchField label="Найти" onChange={setValue} value={value} />
    }
    render(<Search />)
    const input = screen.getByRole('searchbox', { name: 'Найти' })

    await user.type(input, 'ром')
    expect(input).toHaveValue('ром')
    await user.keyboard('{Enter}')
    expect(input).toHaveValue('ром')
    await user.keyboard('{Escape}')
    expect(input).toHaveValue('')
  })

  it('SegmentedControl выбирает вариант', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const options = [{ label: 'Один', value: 'one' }, { label: 'Два', value: 'two' }]
    const { container } = render(
      <SegmentedControl label="Выбор" name="pick" onChange={onChange} options={options} showRadio value="one" />,
    )

    expect(screen.getByRole('radiogroup', { name: 'Выбор' })).toHaveClass('segmented--radio')
    expect(screen.getByRole('radio', { name: 'Один' })).toBeChecked()
    await user.click(screen.getByRole('radio', { name: 'Два' }))
    expect(onChange).toHaveBeenCalledWith('two')
    expect(container.querySelector('.segmented')).toBeInTheDocument()
  })
})

describe('Menu', () => {
  it('открывается, выполняет пункт и закрывается', async () => {
    const user = userEvent.setup()
    const onDelete = vi.fn()
    render(<Menu items={[{ label: 'Изменить', onSelect: vi.fn() }, { label: 'Удалить', onSelect: onDelete, tone: 'danger' }]} label="Действия" tooltip="Ещё" />)
    const toggle = screen.getByRole('button', { name: 'Действия' })

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('menuitem', { name: 'Удалить' })).toHaveClass('menu__item--danger')
    await user.click(screen.getByRole('menuitem', { name: 'Удалить' }))

    expect(onDelete).toHaveBeenCalled()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('закрывается кликом снаружи, Escape и повторным нажатием', async () => {
    const user = userEvent.setup()
    render(<><Menu items={[{ label: 'Пункт', onSelect: vi.fn() }]} label="Действия" tooltip="Ещё" /><p>Снаружи</p></>)
    const toggle = screen.getByRole('button', { name: 'Действия' })

    await user.click(toggle)
    await user.click(screen.getByRole('menu'))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    await user.click(screen.getByText('Снаружи'))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    await user.click(toggle)
    await user.keyboard('{Shift}')
    expect(screen.getByRole('menu')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    await user.click(toggle)
    await user.click(toggle)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })
})

describe('Dialog', () => {
  it('открывается модально, фокусирует поле и закрывается кнопкой', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<Dialog onClose={onClose} title="Окно"><input aria-label="Поле" /></Dialog>)

    expect(screen.getByRole('dialog', { name: 'Окно' })).toHaveAttribute('open')
    expect(screen.getByLabelText('Поле')).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Закрыть' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('без closedBy закрывается кликом по фону, но не по отступу окна', () => {
    const onClose = vi.fn()
    render(<Dialog onClose={onClose} title="Окно"><p>Текст</p></Dialog>)
    const dialog = screen.getByRole('dialog')
    vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ height: 100, width: 100, x: 50, y: 50 }))

    fireEvent.click(dialog, { clientX: 60, clientY: 60 })
    fireEvent.click(screen.getByText('Текст'), { clientX: 10, clientY: 10 })
    expect(onClose).not.toHaveBeenCalled()

    for (const [clientX, clientY] of [[10, 60], [200, 60], [60, 10], [60, 200]]) {
      fireEvent.click(dialog, { clientX, clientY })
    }
    expect(onClose).toHaveBeenCalledTimes(4)
  })

  it('с closedBy отдаёт клик по фону браузеру', () => {
    Object.defineProperty(HTMLDialogElement.prototype, 'closedBy', { configurable: true, value: 'none', writable: true })
    const onClose = vi.fn()
    try {
      render(<Dialog onClose={onClose} title="Окно"><p>Текст</p></Dialog>)
      const dialog = screen.getByRole<HTMLDialogElement & { closedBy: string }>('dialog')

      fireEvent.click(dialog, { clientX: -10, clientY: -10 })

      expect(dialog.closedBy).toBe('any')
      expect(onClose).not.toHaveBeenCalled()
    } finally {
      Reflect.deleteProperty(HTMLDialogElement.prototype, 'closedBy')
    }
  })
})

describe('useConfirm', () => {
  function Confirmable({ onResult, options }: Readonly<{ onResult: (value: boolean) => void; options: ConfirmOptions }>) {
    const [confirm, dialog] = useConfirm()
    return (
      <>
        <button onClick={() => { void confirm(options).then(onResult) }} type="button">Спросить</button>
        {dialog}
      </>
    )
  }

  it('возвращает ответ и закрывает окно', async () => {
    const user = userEvent.setup()
    const onResult = vi.fn()
    render(<Confirmable onResult={onResult} options={{ action: 'Удалить', message: 'Точно?', title: 'Удалить?', tone: 'danger' }} />)

    await user.click(screen.getByRole('button', { name: 'Спросить' }))
    expect(screen.getByRole('dialog', { name: 'Удалить?' })).toHaveTextContent('Точно?')
    expect(screen.getByRole('button', { name: 'Удалить' })).toHaveClass('primary-button--danger')
    await user.click(screen.getByRole('button', { name: 'Удалить' }))
    expect(onResult).toHaveBeenLastCalledWith(true)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Спросить' }))
    await user.click(screen.getByRole('button', { name: 'Отмена' }))
    expect(onResult).toHaveBeenLastCalledWith(false)

    await user.click(screen.getByRole('button', { name: 'Спросить' }))
    act(() => { screen.getByRole<HTMLDialogElement>('dialog').close() })
    expect(onResult).toHaveBeenLastCalledWith(false)
  })

  it('обычное подтверждение без красной кнопки', async () => {
    const user = userEvent.setup()
    render(<Confirmable onResult={vi.fn()} options={{ action: 'Отправить', message: 'Письма', title: 'Отправить?' }} />)

    await user.click(screen.getByRole('button', { name: 'Спросить' }))

    expect(screen.getByRole('button', { name: 'Отправить' })).not.toHaveClass('primary-button--danger')
  })
})
