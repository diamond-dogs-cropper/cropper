import { useEffect, useId, useRef, type ReactNode } from 'react'
import { IconButton } from './IconButton'
import { CloseIcon } from './icons'

interface DialogProps {
  children: ReactNode
  onClose: () => void
  title: string
}

function isOutside(box: DOMRect, event: MouseEvent) {
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
}

function closeOnBackdrop(dialog: HTMLDialogElement, close: () => void) {
  // Клик по отступу внутри окна тоже приходит с target === dialog, поэтому сверяем координаты.
  const listener = (event: MouseEvent) => {
    if (event.target === dialog && isOutside(dialog.getBoundingClientRect(), event)) {
      close()
    }
  }
  dialog.addEventListener('click', listener)
  return () => { dialog.removeEventListener('click', listener) }
}

export function Dialog({ children, onClose, title }: Readonly<DialogProps>) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    ref.current?.showModal()
    ref.current?.querySelector<HTMLElement>('input, textarea')?.focus()
  }, [])

  // Клик по фону закрывает окно нативно через closedBy; Safari его пока не знает, ему — свой обработчик.
  useEffect(() => {
    const dialog = ref.current
    if (dialog && 'closedBy' in dialog) {
      dialog.closedBy = 'any'
    }
    return dialog && !('closedBy' in dialog) ? closeOnBackdrop(dialog, onClose) : undefined
  }, [onClose])

  return (
    <dialog aria-labelledby={titleId} className="dialog" onClose={onClose} ref={ref}>
      <div className="dialog__head">
        <h2 id={titleId}>{title}</h2>
        <IconButton label="Закрыть" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </div>
      {children}
    </dialog>
  )
}
