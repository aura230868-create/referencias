import { useEffect, useRef } from 'react'
import type Konva from 'konva'
import { Group, Image as KonvaImage, Rect, Shape, Transformer } from 'react-konva'
import { usesOverlay, type BoardImage, type CropRect, type Media } from '../db/db'
import { placeOverlay } from './videoOverlay'

/** Menor lado permitido para o corte, em pixels da imagem. */
const MIN_SIDE = 8

export interface CropEditorApi {
  /** Resultado do corte: nova área e nova posição, para a imagem não "pular" na tela. */
  commit(): Pick<BoardImage, 'crop' | 'x' | 'y'>
  /** Volta o retângulo para a imagem inteira. */
  reset(): void
}

export const fullCrop = (item: BoardImage): CropRect => ({ x: 0, y: 0, width: item.width, height: item.height })
export const cropOf = (item: BoardImage): CropRect => item.crop ?? fullCrop(item)

interface Props {
  item: BoardImage
  image: Media
  apiRef: React.RefObject<CropEditorApi | null>
}

/**
 * Mostra a imagem inteira esmaecida e, por cima, a área cortada com alças nas bordas.
 * Tudo acontece em coordenadas da imagem (o Group aplica posição, rotação, escala e espelhamento).
 */
export default function CropEditor({ item, image, apiRef }: Props) {
  const groupRef = useRef<Konva.Group>(null)
  const rectRef = useRef<Konva.Rect>(null)
  const previewRef = useRef<Konva.Image>(null)
  const trRef = useRef<Konva.Transformer>(null)
  const start = cropOf(item)
  const W = item.width
  const H = item.height
  const overlay = usesOverlay(item)

  useEffect(() => {
    trRef.current?.nodes(rectRef.current ? [rectRef.current] : [])
  }, [])

  /** Mantém o retângulo dentro da imagem e atualiza a prévia. */
  const sync = () => {
    const r = rectRef.current
    const p = previewRef.current
    if (!r || !p) return
    let w = Math.max(MIN_SIDE, r.width() * r.scaleX())
    let h = Math.max(MIN_SIDE, r.height() * r.scaleY())
    const x = Math.min(Math.max(0, r.x()), W - MIN_SIDE)
    const y = Math.min(Math.max(0, r.y()), H - MIN_SIDE)
    w = Math.min(w, W - x)
    h = Math.min(h, H - y)
    r.setAttrs({ x, y, width: w, height: h, scaleX: 1, scaleY: 1 })
    p.position({ x, y })
    p.size({ width: w, height: h })
    p.crop({ x, y, width: w, height: h })
  }

  const onDragMove = () => {
    const r = rectRef.current
    if (!r) return
    // Arrastar move a área sem mudar o tamanho.
    r.x(Math.min(Math.max(0, r.x()), W - r.width()))
    r.y(Math.min(Math.max(0, r.y()), H - r.height()))
    sync()
  }

  useEffect(() => {
    apiRef.current = {
      commit() {
        const r = rectRef.current!
        const g = groupRef.current!
        const crop = { x: r.x(), y: r.y(), width: r.width(), height: r.height() }
        const isFull = crop.x < 0.5 && crop.y < 0.5 && crop.width > W - 0.5 && crop.height > H - 0.5
        const center = g.getTransform().point({ x: crop.x + crop.width / 2, y: crop.y + crop.height / 2 })
        return { crop: isFull ? undefined : crop, x: center.x, y: center.y }
      },
      reset() {
        rectRef.current?.setAttrs({ x: 0, y: 0, width: W, height: H, scaleX: 1, scaleY: 1 })
        sync()
        trRef.current?.forceUpdate()
      },
    }
    return () => {
      apiRef.current = null
    }
  })

  return (
    <>
      <Group
        ref={groupRef}
        x={item.x}
        y={item.y}
        offsetX={start.x + start.width / 2}
        offsetY={start.y + start.height / 2}
        scaleX={item.scale * (item.flipX ? -1 : 1)}
        scaleY={item.scale}
        rotation={item.rotation}
      >
        {overlay ? (
          // Vídeo/GIF: o elemento real aparece inteiro sob o canvas; aqui só escurece o que fica de fora.
          <Shape
            listening={false}
            sceneFunc={(ctx, shape) => {
              placeOverlay(image,shape.getAbsoluteTransform().getMatrix(), item, null, {
                z: 100000,
                grayscale: !!item.grayscale,
              })
              const r = rectRef.current
              const c = ctx._context
              c.beginPath()
              c.rect(0, 0, W, H)
              if (r) c.rect(r.x(), r.y(), r.width() * r.scaleX(), r.height() * r.scaleY())
              c.fillStyle = 'rgba(20, 20, 20, 0.7)'
              c.fill('evenodd')
            }}
          />
        ) : (
          <KonvaImage image={image} width={W} height={H} opacity={0.3} listening={false} />
        )}
        <KonvaImage
          ref={previewRef}
          image={image}
          x={start.x}
          y={start.y}
          width={start.width}
          height={start.height}
          crop={start}
          listening={false}
          visible={!overlay}
        />
        <Rect
          ref={rectRef}
          x={start.x}
          y={start.y}
          width={start.width}
          height={start.height}
          fill="rgba(0,0,0,0)"
          draggable
          onDragMove={onDragMove}
          onDragEnd={(e) => (e.cancelBubble = true)}
          onTransform={sync}
          onTransformEnd={sync}
        />
      </Group>
      <Transformer
        ref={trRef}
        rotateEnabled={false}
        keepRatio={false}
        flipEnabled={false}
        enabledAnchors={[
          'top-left',
          'top-center',
          'top-right',
          'middle-right',
          'bottom-right',
          'bottom-center',
          'bottom-left',
          'middle-left',
        ]}
        anchorSize={22}
        anchorCornerRadius={4}
        anchorStroke="#f5f5f5"
        anchorFill="#141414"
        borderStroke="#f5f5f5"
        borderStrokeWidth={1.5}
        borderDash={[6, 4]}
        ignoreStroke
      />
    </>
  )
}
