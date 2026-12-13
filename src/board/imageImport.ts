import type { BoardImage, BoardView } from '../db/db'

/** Lado máximo guardado. Fotos maiores são reduzidas para caber na memória do tablet. */
export const MAX_SIDE = 4096

export interface PreparedImage {
  blob: Blob
  mimeType: string
  width: number
  height: number
}

/** Lê dimensões e, se a imagem for muito grande, reduz para MAX_SIDE no lado maior. */
export async function prepareImage(file: Blob): Promise<PreparedImage | null> {
  if (!file.type.startsWith('image/')) return null
  let bmp: ImageBitmap
  try {
    bmp = await createImageBitmap(file)
  } catch {
    return null
  }
  const { width, height } = bmp
  const longest = Math.max(width, height)
  // GIF fica como veio: redesenhar num canvas perderia a animação.
  if (longest <= MAX_SIDE || file.type === 'image/gif') {
    bmp.close()
    return { blob: file, mimeType: file.type, width, height }
  }
  const k = MAX_SIDE / longest
  const w = Math.round(width * k)
  const h = Math.round(height * k)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  const type = file.type === 'image/png' || file.type === 'image/webp' ? file.type : 'image/jpeg'
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, type, 0.92))
  if (!blob) return null
  return { blob, mimeType: type, width: w, height: h }
}

const VIDEO_EXT: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  '3gp': 'video/3gpp',
}

/** Tipo do vídeo; alguns arquivos chegam sem tipo, então olha a extensão. */
function videoType(file: Blob): string | null {
  if (file.type.startsWith('video/')) return file.type
  if (file.type || !(file instanceof File)) return null
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return VIDEO_EXT[ext] ?? null
}

/**
 * Vídeos são guardados como vieram (sem recomprimir). Só confere se o aparelho
 * consegue abrir o arquivo e lê as dimensões.
 */
export async function prepareVideo(file: Blob): Promise<PreparedImage | null> {
  const type = videoType(file)
  if (!type) return null
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.muted = true
  video.preload = 'metadata'
  try {
    const ok = await new Promise<boolean>((res) => {
      const timer = setTimeout(() => res(false), 20_000)
      video.onloadedmetadata = () => (clearTimeout(timer), res(true))
      video.onerror = () => (clearTimeout(timer), res(false))
      video.src = url
    })
    // Sem imagem (ex.: só áudio) não serve como referência.
    if (!ok || !video.videoWidth || !video.videoHeight) return null
    const blob = file.type === type ? file : new Blob([file], { type })
    return { blob, mimeType: type, width: video.videoWidth, height: video.videoHeight }
  } finally {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}

/** Imagem ou vídeo; null se o arquivo não for nenhum dos dois (ou não abrir). */
export const prepareMedia = (file: Blob) => (videoType(file) ? prepareVideo(file) : prepareImage(file))

type NewImage = Omit<BoardImage, 'id' | 'boardId' | 'z' | 'createdAt'>

/**
 * Distribui imagens novas em linhas, centralizadas no que está visível na tela.
 * x/y são o centro da imagem (as imagens giram e espelham em torno do centro).
 */
export function layoutNew(
  prepared: PreparedImage[],
  view: BoardView,
  viewport: { width: number; height: number },
  /** Ponto do quadro onde centralizar (ex.: onde o dedo segurou). Padrão: centro da tela. */
  anchor?: { x: number; y: number },
): NewImage[] {
  const worldW = viewport.width / view.scale
  const worldH = viewport.height / view.scale
  const cx = anchor?.x ?? (viewport.width / 2 - view.x) / view.scale
  const cy = anchor?.y ?? (viewport.height / 2 - view.y) / view.scale
  const targetH = worldH * (prepared.length === 1 ? 0.6 : 0.3)
  const maxRowW = worldW * 0.9
  const gap = worldH * 0.02

  const sized = prepared.map((p) => {
    let s = targetH / p.height
    if (p.width * s > maxRowW) s = maxRowW / p.width
    return { p, s, w: p.width * s, h: p.height * s }
  })

  const rows: (typeof sized)[] = []
  let row: typeof sized = []
  let rowW = 0
  for (const it of sized) {
    if (row.length && rowW + gap + it.w > maxRowW) {
      rows.push(row)
      row = []
      rowW = 0
    }
    rowW += (row.length ? gap : 0) + it.w
    row.push(it)
  }
  if (row.length) rows.push(row)

  const rowHeights = rows.map((r) => Math.max(...r.map((i) => i.h)))
  const totalH = rowHeights.reduce((a, b) => a + b, 0) + gap * (rows.length - 1)
  let y = cy - totalH / 2
  const out: NewImage[] = []
  rows.forEach((r, ri) => {
    const rw = r.reduce((a, i) => a + i.w, 0) + gap * (r.length - 1)
    let x = cx - rw / 2
    for (const it of r) {
      out.push({
        blob: it.p.blob,
        mimeType: it.p.mimeType,
        width: it.p.width,
        height: it.p.height,
        x: x + it.w / 2,
        y: y + rowHeights[ri] / 2,
        scale: it.s,
        rotation: 0,
        flipX: false,
        locked: false,
        grayscale: false,
      })
      x += it.w + gap
    }
    y += rowHeights[ri] + gap
  })
  return out
}

/** Imagens e vídeos de um evento de colar (Ctrl+V). */
export function imagesFromPasteEvent(e: ClipboardEvent): Blob[] {
  const out: Blob[] = []
  for (const item of e.clipboardData?.items ?? []) {
    if (item.kind === 'file' && (item.type.startsWith('image/') || item.type.startsWith('video/'))) {
      const f = item.getAsFile()
      if (f) out.push(f)
    }
  }
  return out
}

export class ClipboardError extends Error {
  constructor(public reason: 'unsupported' | 'denied' | 'empty') {
    super(reason)
  }
}

/** Lê imagens da área de transferência pelo botão "Colar" (pede permissão no Android). */
export async function readClipboardImages(): Promise<Blob[]> {
  if (!navigator.clipboard?.read) throw new ClipboardError('unsupported')
  let items: ClipboardItems
  try {
    items = await navigator.clipboard.read()
  } catch (err) {
    throw new ClipboardError(err instanceof DOMException && err.name === 'NotAllowedError' ? 'denied' : 'empty')
  }
  const out: Blob[] = []
  for (const item of items) {
    const type = item.types.find((t) => t.startsWith('image/'))
    if (type) out.push(await item.getType(type))
  }
  if (!out.length) throw new ClipboardError('empty')
  return out
}
