import { useEffect, useRef } from 'react'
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
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (canvasRef.current) {
      drawLogo(canvasRef.current, { crop, logo, placement, template }, PREVIEW_SIZE)
    }
  }, [crop, logo, placement, template])

  return (
    <canvas
      aria-label="Предпросмотр готовой плашки"
      ref={canvasRef}
      style={{ aspectRatio: `${String(template.width)} / ${String(template.height)}` }}
    />
  )
}
