import { useState } from 'react'

const MERGE_WINDOW = 700

interface HistoryState<T> {
  future: T[]
  group: string
  initial: T
  past: T[]
  present: T
  time: number
}

function isSame<T>(a: T, b: T): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function startHistory<T>(present: T): HistoryState<T> {
  return { present, future: [], group: '', initial: present, past: [], time: 0 }
}

function stepBack<T>(current: HistoryState<T>): HistoryState<T> {
  const previous = current.past.at(-1)
  if (previous === undefined) {
    return current
  }
  return { ...current, future: [current.present, ...current.future], group: '', past: current.past.slice(0, -1), present: previous, time: 0 }
}

function stepForward<T>(current: HistoryState<T>): HistoryState<T> {
  const [next, ...rest] = current.future
  if (next === undefined) {
    return current
  }
  return { ...current, future: rest, group: '', past: [...current.past, current.present], present: next, time: 0 }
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
        initial: current.initial,
        past: isMerged ? current.past : [...current.past, current.present],
        present: next,
        time: now,
      }
    })
  }

  // «Сбросить всё» — обычный шаг истории, его тоже можно отменить.
  function reset() {
    change(() => history.initial)
  }

  return {
    change,
    reset,
    canRedo: history.future.length > 0,
    canUndo: history.past.length > 0,
    redo: () => { setHistory(stepForward) },
    restart: (next: T) => { setHistory(startHistory(next)) },
    undo: () => { setHistory(stepBack) },
    value: history.present,
  }
}
