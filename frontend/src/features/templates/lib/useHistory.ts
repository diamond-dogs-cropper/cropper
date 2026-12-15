import { useState } from 'react'

const MERGE_WINDOW = 700

interface HistoryState<T> {
  future: T[]
  group: string
  past: T[]
  present: T
  time: number
}

function isSame<T>(a: T, b: T): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function startHistory<T>(present: T): HistoryState<T> {
  return { present, future: [], group: '', past: [], time: 0 }
}

export function useHistory<T>(initial: T) {
  const [history, setHistory] = useState(() => startHistory(initial))

  // Перетаскивание и ползунок шлют десятки изменений подряд: изменения одной группы без паузы
  // складываются в один шаг, иначе «Отменить» сдвигало бы логотип на пиксель.
  // Изменение, которое ничего не поменяло, группу не продлевает: иначе следующий настоящий сдвиг
  // склеился бы с прошлым шагом и не отменялся отдельно.
  function change(update: (current: T) => T, group = '') {
    const now = Date.now()
    setHistory(current => {
      const next = update(current.present)
      if (isSame(next, current.present)) {
        return current
      }
      const isMerged = group !== '' && group === current.group && now - current.time < MERGE_WINDOW
      return {
        group,
        future: [],
        past: isMerged ? current.past : [...current.past, current.present],
        present: next,
        time: now,
      }
    })
  }

  function undo() {
    setHistory(current => {
      const previous = current.past.at(-1)
      if (previous === undefined) {
        return current
      }
      return { future: [current.present, ...current.future], group: '', past: current.past.slice(0, -1), present: previous, time: 0 }
    })
  }

  function redo() {
    setHistory(current => {
      const [next, ...rest] = current.future
      if (next === undefined) {
        return current
      }
      return { future: rest, group: '', past: [...current.past, current.present], present: next, time: 0 }
    })
  }

  function restart(next: T) {
    setHistory(startHistory(next))
  }

  return {
    change,
    redo,
    restart,
    undo,
    canRedo: history.future.length > 0,
    canUndo: history.past.length > 0,
    value: history.present,
  }
}
