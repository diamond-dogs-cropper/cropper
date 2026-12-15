import { isTypingTarget, useKeyDown } from '../../../features/templates/lib/useKeyDown'
import { RedoIcon, UndoIcon } from '../../../shared/ui/icons'

export interface HistoryControl {
  canRedo: boolean
  canUndo: boolean
  onRedo: () => void
  onReset: () => void
  onUndo: () => void
}

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent)
const MOD = isMac ? '⌘' : 'Ctrl+'
const UNDO_KEYS = new Set(['z', 'я'])
const REDO_KEYS = new Set(['y', 'н'])

export function EditorHistory({ history }: Readonly<{ history: HistoryControl }>) {
  useKeyDown(event => {
    if (isTypingTarget(event.target) || !(event.ctrlKey || event.metaKey)) {
      return
    }
    const key = event.key.toLowerCase()
    const isRedo = REDO_KEYS.has(key) || (event.shiftKey && UNDO_KEYS.has(key))
    if (!isRedo && !UNDO_KEYS.has(key)) {
      return
    }
    event.preventDefault()
    if (isRedo) {
      history.onRedo()
    } else {
      history.onUndo()
    }
  })

  return (
    <div aria-label="История изменений" className="editor-history" role="toolbar">
      <button
        className="outline-button outline-button--small"
        disabled={!history.canUndo}
        onClick={history.onUndo}
        title={`Отменить (${MOD}Z)`}
        type="button"
      >
        <UndoIcon />
        Отменить
      </button>
      <button
        className="outline-button outline-button--small"
        disabled={!history.canRedo}
        onClick={history.onRedo}
        title={`Повторить (${MOD}Shift+Z)`}
        type="button"
      >
        <RedoIcon />
        Повторить
      </button>
      <button className="text-button" disabled={!history.canUndo} onClick={history.onReset} type="button">
        Сбросить всё
      </button>
      <span className="editor-history__keys">
        <kbd>{MOD}Z</kbd> отменить
      </span>
    </div>
  )
}
