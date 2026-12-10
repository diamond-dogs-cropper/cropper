import { useEffect, type RefObject } from 'react'

function listenForDismiss(ref: RefObject<HTMLElement | null>, close: () => void) {
  const closeOutside = (event: PointerEvent) => {
    if (!ref.current?.contains(event.target as Node)) {
      close()
    }
  }
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      close()
    }
  }
  document.addEventListener('pointerdown', closeOutside)
  document.addEventListener('keydown', closeOnEscape)
  return () => {
    document.removeEventListener('pointerdown', closeOutside)
    document.removeEventListener('keydown', closeOnEscape)
  }
}

export function useDismiss(ref: RefObject<HTMLElement | null>, isOpen: boolean, close: () => void) {
  useEffect(() => (isOpen ? listenForDismiss(ref, close) : undefined), [close, isOpen, ref])
}
