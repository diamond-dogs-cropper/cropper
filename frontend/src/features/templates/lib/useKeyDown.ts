import { useEffect, useRef } from 'react'

export function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('input, textarea, select, [contenteditable], dialog') !== null
}

export function useKeyDown(handler: (event: KeyboardEvent) => void) {
  const handlerRef = useRef(handler)

  useEffect(() => {
    handlerRef.current = handler
  })

  useEffect(() => {
    const listen = (event: KeyboardEvent) => { handlerRef.current(event) }
    globalThis.addEventListener('keydown', listen)
    return () => { globalThis.removeEventListener('keydown', listen) }
  }, [])
}
