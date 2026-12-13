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

export function EditorHistory({ history }: Readonly<{ history: HistoryControl }>) {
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
