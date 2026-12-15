import { useCallback } from 'react'
import {
  drawLogo,
  type CropArea,
  type LoadedLogo,
  type Placement,
} from '../../../features/templates/lib/logoFile'
import type { Template } from '../../../features/templates/model/templates.types'

interface LogoCanvasProps {
  crop: CropArea
  logo: LoadedLogo
  placement: Placement
  template: Template
}

const PREVIEW_SIZE = 1200

export function LogoCanvas({ crop, logo, placement, template }: Readonly<LogoCanvasProps>) {
  // Новый ref-колбэк на каждое изменение: React отдаёт ему canvas, и плашка перерисовывается
  // до отрисовки страницы; при удалении canvas приходит null.
  const draw = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      if (canvas) {
        drawLogo(canvas, { crop, logo, placement, template }, PREVIEW_SIZE)
      }
    },
    [crop, logo, placement, template],
  )

  return (
    <canvas
      aria-label="Предпросмотр готовой плашки"
      ref={draw}
      style={{ aspectRatio: `${String(template.width)} / ${String(template.height)}` }}
    />
  )
}
