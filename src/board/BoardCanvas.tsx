import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
import Konva from 'konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import { Image as KonvaImage, Layer, Stage, Transformer } from 'react-konva'
import { usesOverlay, type BoardImage, type BoardView, type Media } from '../db/db'
import CropEditor, { cropOf, type CropEditorApi } from './CropEditor'
import { togglePlay } from './VideoControls'
import { placeOverlay, VIDEO_HOST_ID } from './videoOverlay'

// Permite pinça enquanto algo está sendo arrastado, e pan com o botão do meio.
Konva.hitOnDragEnabled = true
Konva.dragButtons = [0, 1]
// Um leve tremor do dedo não deve virar arraste (importante para o toque longo).
Konva.dragDistance = 6

const LONG_PRESS_MS = 500
const LONG_PRESS_SLOP = 10

const MIN_SCALE = 0.02
const MAX_SCALE = 40
const THUMB_SIZE = 480
const clamp = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s))

export interface CanvasApi {
  getView(): BoardView
  getViewportSize(): { width: number; height: number }
  fitToScreen(animate?: boolean): void
  captureThumbnail(): Promise<Blob | null>
}

interface Props {
  items: BoardImage[]
  elements: Map<string, Media>
  initialView: BoardView
  selectedId: string | null
  handMode: boolean
  /** Imagem em modo de corte (ou null). */
  croppingId: string | null
  cropApiRef: React.RefObject<CropEditorApi | null>
  /** Quadro inteiro em escala de cinza (só na exibição). */
  grayscale: boolean
  /** Conta-gotas ativo: tocar numa imagem lê a cor. */
  pickerMode: boolean
  /** final = dedo/caneta levantado (hora de copiar). */
  onPick: (hex: string, final: boolean) => void
  /** Toque longo (ou clique direito) num espaço vazio: posição na tela e no quadro. */
  onLongPress: (screen: { x: number; y: number }, world: { x: number; y: number }) => void
  apiRef: React.RefObject<CanvasApi | null>
  onSelect: (id: string | null) => void
  onItemChange: (id: string, changes: Partial<BoardImage>) => void
  onViewChange: (view: BoardView) => void
  /** Chamado ao sair da tela, com a miniatura capturada antes do canvas ser destruído. */
  onUnmountCapture: (thumb: Promise<Blob | null>) => void
}

export default function BoardCanvas(props: Props) {
  const { items, elements, selectedId, handMode, croppingId, pickerMode } = props
  const sorted = useMemo(() => [...items].sort((a, b) => a.z - b.z), [items])
  const croppingItem = croppingId ? items.find((i) => i.id === croppingId) : undefined
  const croppingEl = croppingId ? elements.get(croppingId) : undefined
  const containerRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Konva.Stage>(null)
  const contentRef = useRef<Konva.Layer>(null)
  const trRef = useRef<Konva.Transformer>(null)
  const pinch = useRef<{ center: { x: number; y: number }; dist: number } | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })

  // Sempre a versão mais recente dos callbacks, sem recriar handlers.
  const cb = useRef(props)
  useLayoutEffect(() => {
    cb.current = props
  })

  // Acompanha o tamanho da tela (rotação do tablet, janela redimensionada).
  useLayoutEffect(() => {
    const el = containerRef.current!
    const update = () => setSize({ width: el.clientWidth, height: el.clientHeight })
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Câmera inicial salva no quadro.
  useLayoutEffect(() => {
    const s = stageRef.current!
    s.position({ x: props.initialView.x, y: props.initialView.y })
    s.scale({ x: props.initialView.scale, y: props.initialView.scale })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const getView = (): BoardView => {
    const s = stageRef.current!
    return { x: s.x(), y: s.y(), scale: s.scaleX() }
  }
  const emitView = () => cb.current.onViewChange(getView())

  const fitToScreen = (animate = true) => {
    const s = stageRef.current
    const layer = contentRef.current
    if (!s || !layer) return
    const w = s.width()
    const h = s.height()
    let target = { x: w / 2, y: h / 2, scale: 1 }
    if (layer.children.length) {
      const box = layer.getClientRect({ relativeTo: s })
      // Deixa livre o topo (nome do quadro) e a base (barra de ferramentas).
      const pad = Math.min(w, h) * 0.04
      const top = 60
      const bottom = 84
      const availW = w - 2 * pad
      const availH = h - top - bottom
      const scale = clamp(Math.min(availW / box.width, availH / box.height))
      target = {
        x: w / 2 - (box.x + box.width / 2) * scale,
        y: top + availH / 2 - (box.y + box.height / 2) * scale,
        scale,
      }
    }
    if (animate) {
      s.to({
        x: target.x,
        y: target.y,
        scaleX: target.scale,
        scaleY: target.scale,
        duration: 0.25,
        easing: Konva.Easings.EaseInOut,
        onFinish: emitView,
      })
    } else {
      s.position({ x: target.x, y: target.y })
      s.scale({ x: target.scale, y: target.scale })
      emitView()
    }
  }

  /** Renderiza só as imagens (sem alças) num JPEG pequeno, para o card do Hub. */
  const captureThumbnail = (): Promise<Blob | null> => {
    const layer = contentRef.current
    if (!layer || !layer.children.length) return Promise.resolve(null)
    const box = layer.getClientRect()
    if (!box.width || !box.height) return Promise.resolve(null)
    const ratio = THUMB_SIZE / Math.max(box.width, box.height)
    const src = layer.toCanvas({ x: box.x, y: box.y, width: box.width, height: box.height, pixelRatio: ratio })
    const out = document.createElement('canvas')
    out.width = src.width
    out.height = src.height
    const ctx = out.getContext('2d')!
    ctx.fillStyle = '#141414'
    ctx.fillRect(0, 0, out.width, out.height)
    ctx.drawImage(src, 0, 0)
    return new Promise((res) => out.toBlob(res, 'image/jpeg', 0.82))
  }

  useLayoutEffect(() => {
    props.apiRef.current = {
      getView,
      getViewportSize: () => ({ width: stageRef.current?.width() ?? 0, height: stageRef.current?.height() ?? 0 }),
      fitToScreen,
      captureThumbnail,
    }
  })

  // Captura a miniatura antes do Konva destruir o canvas (este cleanup roda antes do do Stage).
  useLayoutEffect(
    () => () => {
      try {
        cb.current.onUnmountCapture(captureThumbnail())
      } catch {
        cb.current.onUnmountCapture(Promise.resolve(null))
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  // Liga as alças de seleção à imagem selecionada.
  useEffect(() => {
    const tr = trRef.current
    const layer = contentRef.current
    if (!tr || !layer) return
    const item = items.find((i) => i.id === selectedId)
    const node = item && !item.locked && !croppingId ? layer.findOne('#' + item.id) : undefined
    tr.nodes(node ? [node] : [])
    tr.getLayer()?.batchDraw()
  }, [selectedId, items, elements, croppingId])

  // Vídeos tocam sozinhos na camada HTML; o canvas só redesenha para mostrar/esconder o ícone de play.
  useEffect(() => {
    const layer = contentRef.current
    const vids = [...elements.values()].filter((e): e is HTMLVideoElement => e instanceof HTMLVideoElement)
    if (!layer || !vids.length) return
    const redraw = () => layer.batchDraw()
    const on = (v: HTMLVideoElement, add: boolean) => {
      const m = add ? 'addEventListener' : 'removeEventListener'
      v[m]('play', redraw)
      v[m]('pause', redraw)
      v[m]('loadeddata', redraw)
    }
    vids.forEach((v) => on(v, true))
    redraw()
    return () => vids.forEach((v) => on(v, false))
  }, [elements])

  // ---------- Gestos ----------

  const onWheel = (e: KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault()
    const s = stageRef.current!
    const pointer = s.getPointerPosition()
    if (!pointer) return
    const old = s.scaleX()
    // Ctrl+roda = pinça do touchpad, que manda deltas menores.
    const factor = Math.exp(-e.evt.deltaY * (e.evt.ctrlKey ? 0.01 : 0.0015))
    const scale = clamp(old * factor)
    const pointTo = { x: (pointer.x - s.x()) / old, y: (pointer.y - s.y()) / old }
    s.scale({ x: scale, y: scale })
    s.position({ x: pointer.x - pointTo.x * scale, y: pointer.y - pointTo.y * scale })
    emitView()
  }

  const onTouchMove = (e: KonvaEventObject<TouchEvent>) => {
    const t = e.evt.touches
    if (t.length !== 2) return
    cancelPress()
    e.evt.preventDefault()
    const s = stageRef.current!
    // Dois dedos: cancela qualquer arraste em andamento e vira pinça/pan.
    if (s.isDragging()) s.stopDrag()
    contentRef.current?.find('.ref-image').forEach((n) => n.isDragging() && n.stopDrag())
    if (trRef.current?.isTransforming()) trRef.current.stopTransform()

    const rect = s.container().getBoundingClientRect()
    const p1 = { x: t[0].clientX - rect.left, y: t[0].clientY - rect.top }
    const p2 = { x: t[1].clientX - rect.left, y: t[1].clientY - rect.top }
    const center = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y)
    const prev = pinch.current
    pinch.current = { center, dist }
    if (!prev || !prev.dist) return

    const old = s.scaleX()
    const scale = clamp((old * dist) / prev.dist)
    // O ponto do mundo que estava sob o centro dos dedos acompanha os dedos.
    const pointTo = { x: (prev.center.x - s.x()) / old, y: (prev.center.y - s.y()) / old }
    s.scale({ x: scale, y: scale })
    s.position({ x: center.x - pointTo.x * scale, y: center.y - pointTo.y * scale })
  }

  const onTouchEnd = (e: KonvaEventObject<TouchEvent>) => {
    if (pinch.current && e.evt.touches.length < 2) {
      pinch.current = null
      emitView()
    }
  }

  const isStage = (e: KonvaEventObject<unknown>) => e.target === stageRef.current

  // ---------- Conta-gotas ----------

  const picking = useRef(false)
  const pixelCtx = useRef<CanvasRenderingContext2D | null>(null)

  /** Lê a cor ORIGINAL da imagem sob o ponteiro (ignora filtros de P&B). */
  const sampleAt = (pos: { x: number; y: number }): string | null => {
    const shape = stageRef.current?.getIntersection(pos)
    if (!shape || shape.name() !== 'ref-image') return null
    const item = cb.current.items.find((i) => i.id === shape.id())
    const el = item && cb.current.elements.get(item.id)
    if (!item || !el) return null
    const local = shape.getAbsoluteTransform().copy().invert().point(pos)
    const crop = cropOf(item)
    const px = Math.min(item.width - 1, Math.max(0, Math.floor(crop.x + local.x)))
    const py = Math.min(item.height - 1, Math.max(0, Math.floor(crop.y + local.y)))
    if (!pixelCtx.current) {
      const c = document.createElement('canvas')
      c.width = c.height = 1
      pixelCtx.current = c.getContext('2d', { willReadFrequently: true })
    }
    const ctx = pixelCtx.current!
    ctx.clearRect(0, 0, 1, 1)
    ctx.drawImage(el, px, py, 1, 1, 0, 0, 1, 1)
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
    return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()
  }

  // ---------- Toque longo no espaço vazio ----------

  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null)

  const cancelPress = () => {
    if (press.current) clearTimeout(press.current.timer)
    press.current = null
  }

  const firePress = (pos: { x: number; y: number }) => {
    const s = stageRef.current
    if (!s) return
    if (s.isDragging()) s.stopDrag()
    const world = s.getAbsoluteTransform().copy().invert().point(pos)
    navigator.vibrate?.(15)
    cb.current.onLongPress(pos, world)
  }

  const startPress = (e: KonvaEventObject<PointerEvent>) => {
    cancelPress()
    if (!isStage(e) || !e.evt.isPrimary || e.evt.button > 0) return
    if (cb.current.pickerMode || cb.current.croppingId) return
    const pos = stageRef.current?.getPointerPosition()
    if (!pos) return
    press.current = {
      x: pos.x,
      y: pos.y,
      timer: setTimeout(() => {
        const p = press.current
        press.current = null
        if (p) firePress({ x: p.x, y: p.y })
      }, LONG_PRESS_MS),
    }
  }

  const movePress = () => {
    const p = press.current
    const pos = stageRef.current?.getPointerPosition()
    if (p && pos && Math.hypot(pos.x - p.x, pos.y - p.y) > LONG_PRESS_SLOP) cancelPress()
  }

  const pick = (final: boolean) => {
    const pos = stageRef.current?.getPointerPosition()
    const hex = pos ? sampleAt(pos) : null
    if (hex) cb.current.onPick(hex, final)
    if (final) picking.current = false
  }
  const startPick = () => {
    picking.current = true
    pick(false)
  }

  return (
    <div
      ref={containerRef}
      className="absolute inset-0"
      style={{
        touchAction: 'none',
        cursor: pickerMode ? 'crosshair' : handMode ? 'grab' : 'default',
        // P&B do quadro inteiro: filtro só na exibição, as imagens não mudam.
        filter: props.grayscale ? 'grayscale(1)' : undefined,
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Os <video> ficam aqui, sob o canvas (ver videoOverlay.ts). */}
      <div id={VIDEO_HOST_ID} aria-hidden="true" className="pointer-events-none absolute inset-0 isolate z-0 overflow-hidden" />
      <Stage
        ref={stageRef}
        width={size.width}
        height={size.height}
        draggable={!pickerMode}
        onWheel={onWheel}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onPointerDown={(e) => {
          if (pickerMode && e.evt.isPrimary) startPick()
          // Segundo dedo = pinça, não toque longo.
          if (!e.evt.isPrimary) cancelPress()
          else startPress(e)
        }}
        onPointerMove={() => {
          if (picking.current) pick(false)
          movePress()
        }}
        onPointerUp={() => {
          if (picking.current) pick(true)
          cancelPress()
        }}
        onPointerCancel={cancelPress}
        onContextMenu={(e) => {
          // Clique direito (computador) no espaço vazio abre o mesmo menu.
          e.evt.preventDefault()
          if (press.current || !isStage(e) || cb.current.pickerMode || cb.current.croppingId) return
          if ((e.evt as PointerEvent).pointerType === 'touch') return
          const pos = stageRef.current?.getPointerPosition()
          if (pos) firePress(pos)
        }}
        onDragEnd={(e) => isStage(e) && emitView()}
        onClick={(e) => isStage(e) && !cb.current.croppingId && !cb.current.pickerMode && cb.current.onSelect(null)}
        onTap={(e) => isStage(e) && !cb.current.croppingId && !cb.current.pickerMode && cb.current.onSelect(null)}
      >
        <Layer ref={contentRef}>
          {sorted.map((item) => {
            const el = elements.get(item.id)
            if (!el) return null
            return (
              <RefImage
                key={item.id}
                item={item}
                image={el}
                visible={item.id !== croppingId}
                draggable={!handMode && !item.locked && !croppingId && !pickerMode}
                listening={!handMode && !croppingId}
                onPointerDown={() => !cb.current.pickerMode && cb.current.onSelect(item.id)}
                // Toque duplo num vídeo: toca/pausa (funciona também no modo foco).
                onDblTap={() => el instanceof HTMLVideoElement && !cb.current.pickerMode && togglePlay(el)}
                onDblClick={() => el instanceof HTMLVideoElement && !cb.current.pickerMode && togglePlay(el)}
                onDragStart={(e: KonvaEventObject<DragEvent>) => {
                  // Botão do meio sobre uma imagem: move o canvas, não a imagem.
                  if ((e.evt as MouseEvent | undefined)?.button === 1) {
                    e.target.stopDrag()
                    stageRef.current?.startDrag()
                  }
                }}
                onDragEnd={(e: KonvaEventObject<DragEvent>) => {
                  e.cancelBubble = true
                  cb.current.onItemChange(item.id, { x: e.target.x(), y: e.target.y() })
                }}
                onTransformEnd={(e: KonvaEventObject<Event>) => {
                  const n = e.target
                  cb.current.onItemChange(item.id, {
                    x: n.x(),
                    y: n.y(),
                    rotation: n.rotation(),
                    scale: Math.abs(n.scaleY()),
                  })
                }}
              />
            )
          })}
        </Layer>
        <Layer>
          <Transformer
            ref={trRef}
            visible={!handMode}
            keepRatio
            flipEnabled={false}
            enabledAnchors={['top-left', 'top-right', 'bottom-left', 'bottom-right']}
            rotateEnabled
            rotationSnaps={[0, 90, 180, 270]}
            rotationSnapTolerance={4}
            anchorSize={22}
            anchorCornerRadius={11}
            anchorStroke="#7f77dd"
            anchorFill="#ffffff"
            borderStroke="#7f77dd"
            borderStrokeWidth={1.5}
            rotateAnchorOffset={40}
            padding={2}
            boundBoxFunc={(oldBox, newBox) => (Math.abs(newBox.width) < 16 || Math.abs(newBox.height) < 16 ? oldBox : newBox)}
          />
        </Layer>
        {croppingItem && croppingEl && (
          <Layer>
            <CropEditor key={croppingItem.id} item={croppingItem} image={croppingEl} apiRef={props.cropApiRef} />
          </Layer>
        )}
      </Stage>
    </div>
  )
}

type RefImageProps = Omit<ComponentProps<typeof KonvaImage>, 'image'> & {
  item: BoardImage
  image: Media
}

/** Ícone de play no centro do vídeo parado (em coordenadas do vídeo). */
function drawPlayBadge(ctx: CanvasRenderingContext2D, w: number, h: number, flipX: boolean) {
  const r = Math.min(w, h) * 0.11
  const cx = w / 2
  const cy = h / 2
  // O nó espelhado inverte o desenho; desvira o triângulo para continuar apontando à direita.
  const dir = flipX ? -1 : 1
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(20, 20, 20, 0.55)'
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(cx - dir * r * 0.32, cy - r * 0.45)
  ctx.lineTo(cx + dir * r * 0.5, cy)
  ctx.lineTo(cx - dir * r * 0.32, cy + r * 0.45)
  ctx.closePath()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'
  ctx.fill()
}

/** Uma referência no canvas: aplica corte, espelhamento e o P&B individual. */
function RefImage({ item, image, ...rest }: RefImageProps) {
  const ref = useRef<Konva.Image>(null)
  const crop = cropOf(item)
  const video = image instanceof HTMLVideoElement ? image : null
  // Vídeos e GIFs: o próprio navegador exibe o elemento, sob o canvas.
  const overlay = usesOverlay(item) ? image : null

  // Na tela, o elemento real fica sob o canvas: aqui só o posiciona e abre o buraco por onde ele aparece.
  // Em exportações (miniatura), desenha o frame atual como uma imagem comum.
  const sceneFunc = overlay
    ? (ctx: Konva.Context, shape: Konva.Shape) => {
        const native = ctx._context
        if (ctx.canvas === shape.getLayer()?.getCanvas()) {
          placeOverlay(overlay, shape.getAbsoluteTransform().getMatrix(), item, crop, {
            z: shape.zIndex() + 1,
            grayscale: !!item.grayscale,
          })
          native.save()
          native.globalCompositeOperation = 'destination-out'
          native.fillRect(0, 0, crop.width, crop.height)
          native.restore()
        } else {
          if (item.grayscale) native.filter = 'grayscale(1)'
          ;(shape as Konva.Image)._sceneFunc(ctx)
          native.filter = 'none'
        }
        if (video?.paused) drawPlayBadge(native, crop.width, crop.height, item.flipX)
      }
    : undefined

  // Filtros do Konva exigem cache; só cacheia quando o P&B da imagem está ligado.
  useEffect(() => {
    const n = ref.current
    if (!n) return
    if (item.grayscale && !overlay) {
      n.cache()
      n.filters([Konva.Filters.Grayscale])
    } else {
      n.filters([])
      n.clearCache()
    }
    n.getLayer()?.batchDraw()
  }, [item.grayscale, crop.x, crop.y, crop.width, crop.height, image, overlay])

  return (
    <KonvaImage
      ref={ref}
      sceneFunc={sceneFunc}
      id={item.id}
      name="ref-image"
      image={image}
      crop={crop}
      x={item.x}
      y={item.y}
      width={crop.width}
      height={crop.height}
      offsetX={crop.width / 2}
      offsetY={crop.height / 2}
      scaleX={item.scale * (item.flipX ? -1 : 1)}
      scaleY={item.scale}
      rotation={item.rotation}
      perfectDrawEnabled={false}
      {...rest}
    />
  )
}
