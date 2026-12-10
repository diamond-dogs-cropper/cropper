import type { Plate } from '../lib/templateForm'
import { getFormatLabel } from '../lib/templateText'
import type { OutputFormat } from '../model/templates.types'

const AREA = { height: 352, width: 656 }

interface TemplatePreviewProps {
  outputFormat: OutputFormat
  plate: Plate | null
}

function percent(part: number, whole: number): string {
  return `${String((part / whole) * 100)}%`
}

export function TemplatePreview({ outputFormat, plate }: Readonly<TemplatePreviewProps>) {
  return (
    <section className="panel template-preview" aria-labelledby="template-preview-title">
      <div className="template-preview__header">
        <h2 id="template-preview-title">Предпросмотр плашки</h2>
        {plate ? (
          <span>
            {plate.width} × {plate.height}&nbsp;px · {getFormatLabel(outputFormat)}
          </span>
        ) : null}
      </div>
      <div className="template-preview__canvas">
        {plate ? (
          <div
            className={plate.background === null ? 'plate plate--transparent' : 'plate'}
            style={{
              aspectRatio: `${String(plate.width)} / ${String(plate.height)}`,
              background: plate.background ?? undefined,
              width: `min(100%, ${(String(plate.width * Math.min(1, AREA.width / plate.width, AREA.height / plate.height)))}px)`,
            }}
          >
            <div
              className="plate__safe-area"
              style={{
                bottom: percent(plate.padding.bottom, plate.height),
                left: percent(plate.padding.left, plate.width),
                right: percent(plate.padding.right, plate.width),
                top: percent(plate.padding.top, plate.height),
              }}
            >
              <strong>Логотип компании</strong>
            </div>
          </div>
        ) : (
          <p>Укажите размер плашки и отступы, чтобы увидеть предпросмотр.</p>
        )}
      </div>
      {plate ? (
        <div className="template-preview__legend">
          <span className="legend-plate">
            Плашка {plate.width} × {plate.height}&nbsp;px
          </span>
          <span className="legend-safe">
            Место для логотипа {plate.width - plate.padding.left - plate.padding.right} ×{' '}
            {plate.height - plate.padding.top - plate.padding.bottom}&nbsp;px
          </span>
          <span>Рамки в готовый файл не попадут</span>
        </div>
      ) : null}
    </section>
  )
}
