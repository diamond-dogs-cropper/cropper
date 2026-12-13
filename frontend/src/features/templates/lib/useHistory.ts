import { useRef, useState } from 'react'

const MERGE_WINDOW = 700

interface HistoryState<T> {
  future: T[]
  past: T[]
  present: T
}

function isSame<T>(a: T, b: T): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

export function useHistory<T>(initial: T) {
  const [history, setHistory] = useState<HistoryState<T>>({ future: [], past: [], present: initial })
  const lastChange = useRef({ group: '', time: 0 })

  // Перетаскивание и ползунок шлют десятки изменений подряд: изменения одной группы без паузы
  // складываются в один шаг, иначе «Отменить» сдвигало бы логотип на пиксель.
  function change(update: (current: T) => T, group = '') {
    const now = Date.now()
    const isMerged = group !== '' && group === lastChange.current.group && now - lastChange.current.time < MERGE_WINDOW
    lastChange.current = { group, time: now }

    setHistory(current => {
      const next = update(current.present)
      if (isSame(next, current.present)) {
        return current
      }
      return {
        future: [],
        past: isMerged ? current.past : [...current.past, current.present],
        present: next,
      }
    })
  }

  function undo() {
    lastChange.current = { group: '', time: 0 }
    setHistory(({ future, past, present }) => {
      const previous = past.at(-1)
      return previous === undefined ? { future, past, present } : { future: [present, ...future], past: past.slice(0, -1), present: previous }
    })
  }

  function redo() {
    lastChange.current = { group: '', time: 0 }
    setHistory(({ future, past, present }) => {
      const [next, ...rest] = future
      return next === undefined ? { future, past, present } : { future: rest, past: [...past, present], present: next }
    })
  }

  function restart(next: T) {
    lastChange.current = { group: '', time: 0 }
    setHistory({ future: [], past: [], present: next })
  }

  return {
    canRedo: history.future.length > 0,
    canUndo: history.past.length > 0,
    change,
    redo,
    restart,
    undo,
    value: history.present,
  }
}
