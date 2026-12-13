import { useEffect, useRef, useState } from 'react'
import { Modal } from './ui'

const VIEW = 380 // tamaño del recuadro de recorte en pantalla
const OUT = 512 // tamaño de la imagen que se guarda (por defecto)

/**
 * Ventana para elegir qué parte de una imagen usar: se arrastra para moverla y se amplía con
 * la rueda o la barra. Devuelve un JPEG cuadrado de 512 px como data URL.
 */
export function ImageCropper({ file, round, out = OUT, onDone, onCancel }: { file: File; round?: boolean; out?: number; onDone: (dataUrl: string) => void; onCancel: () => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [error, setError] = useState('')
  const [zoom, setZoom] = useState(1)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null)

  useEffect(() => {
    let alive = true
    const url = URL.createObjectURL(file)
    const im = new Image()
    im.onload = () => {
      if (!alive) return
      setError('')
      setImg(im)
      const s = cover(im)
      setPos({ x: (VIEW - im.width * s) / 2, y: (VIEW - im.height * s) / 2 })
    }
    im.onerror = () => alive && setError('No se ha podido abrir la imagen')
    im.src = url
    return () => {
      alive = false
      URL.revokeObjectURL(url)
    }
  }, [file])

  const cover = (im: HTMLImageElement) => Math.max(VIEW / im.width, VIEW / im.height)
  const scale = img ? cover(img) * zoom : 1

  /** La imagen siempre tiene que tapar todo el recuadro. */
  function clamp(p: { x: number; y: number }, s = scale) {
    if (!img) return p
    return {
      x: Math.min(0, Math.max(VIEW - img.width * s, p.x)),
      y: Math.min(0, Math.max(VIEW - img.height * s, p.y)),
    }
  }

  function setZoomAround(z: number, cx = VIEW / 2, cy = VIEW / 2) {
    if (!img) return
    const nz = Math.min(5, Math.max(1, z))
    const ns = cover(img) * nz
    // Mantiene fijo el punto bajo el cursor (o el centro) al ampliar.
    const ix = (cx - pos.x) / scale
    const iy = (cy - pos.y) / scale
    setZoom(nz)
    setPos(clamp({ x: cx - ix * ns, y: cy - iy * ns }, ns))
  }

  function done() {
    if (!img) return
    const canvas = document.createElement('canvas')
    canvas.width = out
    canvas.height = out
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#1b1714'
    ctx.fillRect(0, 0, out, out)
    ctx.drawImage(img, -pos.x / scale, -pos.y / scale, VIEW / scale, VIEW / scale, 0, 0, out, out)
    onDone(canvas.toDataURL('image/jpeg', 0.85))
  }

  return (
    <Modal title="Elige qué parte de la imagen usar" onClose={onCancel} narrow>
      {error ? (
        <p className="error">{error}</p>
      ) : (
        <div className="cropper">
          <div
            className={`crop-view ${round ? 'round' : ''}`}
            style={{ width: VIEW, height: VIEW }}
            onPointerDown={(e) => {
              ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
              drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y }
            }}
            onPointerMove={(e) => {
              const d = drag.current
              if (d) setPos(clamp({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y }))
            }}
            onPointerUp={() => (drag.current = null)}
            onWheel={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              setZoomAround(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top)
            }}
          >
            {img && (
              <img
                src={img.src}
                alt=""
                draggable={false}
                style={{ width: img.width * scale, height: img.height * scale, transform: `translate(${pos.x}px, ${pos.y}px)` }}
              />
            )}
            <div className="crop-guide" />
          </div>
          <label className="zoom-row">
            <span aria-hidden>🔍</span>
            <input type="range" min={1} max={5} step={0.01} value={zoom} onChange={(e) => setZoomAround(Number(e.target.value))} aria-label="Ampliar" />
          </label>
          <p className="hint">Arrastra para mover · rueda del ratón o barra para ampliar</p>
          <div className="row end">
            <button className="btn ghost" onClick={onCancel}>
              Cancelar
            </button>
            <button className="btn primary" onClick={done} disabled={!img}>
              Usar este recorte
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}
