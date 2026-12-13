import { db, type Board, type BoardImage, type BoardView, type CropRect } from '../db/db'
import { addImages, createBoard, createCategory, listBoardImages } from '../db/repo'

/**
 * Formato do backup (.zip):
 *   board.json        metadados do quadro e de cada imagem
 *   images/<n>.<ext>  arquivos originais das imagens e vídeos
 */
const FORMAT = 'referencias-board'
const VERSION = 1

interface BackupImage {
  file: string
  mimeType: string
  width: number
  height: number
  x: number
  y: number
  scale: number
  rotation: number
  flipX: boolean
  z: number
  locked: boolean
  grayscale: boolean
  crop?: CropRect
}

interface BackupFile {
  format: typeof FORMAT
  version: number
  exportedAt: string
  board: { name: string; category: string; view: BoardView }
  images: BackupImage[]
}

export class BackupError extends Error {}

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-matroska': 'mkv',
  'video/3gpp': '3gp',
}

const isMediaType = (t: unknown): t is string =>
  typeof t === 'string' && (t.startsWith('image/') || t.startsWith('video/'))

// O JSZip só é carregado quando alguém exporta ou importa.
const loadZip = () => import('jszip').then((m) => m.default)

/** Nome de arquivo seguro a partir do nome do quadro. */
export function backupFileName(board: Board): string {
  const safe = board.name.replace(/[\\/:*?"<>|]+/g, '').trim() || 'quadro'
  const date = new Date().toISOString().slice(0, 10)
  return `${safe} - ${date}.zip`
}

export async function exportBoard(boardId: string): Promise<{ blob: Blob; fileName: string }> {
  const board = await db.boards.get(boardId)
  if (!board) throw new BackupError('Quadro não encontrado.')
  const category = await db.categories.get(board.categoryId)
  const images = await listBoardImages(boardId)

  const JSZip = await loadZip()
  const zip = new JSZip()
  const meta: BackupFile = {
    format: FORMAT,
    version: VERSION,
    exportedAt: new Date().toISOString(),
    board: { name: board.name, category: category?.name ?? 'Sem categoria', view: board.view },
    images: images.map((img, i) => {
      const file = `images/${String(i + 1).padStart(4, '0')}.${EXT[img.mimeType] ?? 'bin'}`
      // Imagens e vídeos já são comprimidos: guardar sem recomprimir é mais rápido.
      zip.file(file, img.blob, { compression: 'STORE' })
      return {
        file,
        mimeType: img.mimeType,
        width: img.width,
        height: img.height,
        x: img.x,
        y: img.y,
        scale: img.scale,
        rotation: img.rotation,
        flipX: img.flipX,
        z: img.z,
        locked: img.locked,
        grayscale: img.grayscale,
        ...(img.crop ? { crop: img.crop } : {}),
      }
    }),
  }
  if (board.thumbnail) zip.file('thumbnail.jpg', board.thumbnail, { compression: 'STORE' })
  zip.file('board.json', JSON.stringify(meta, null, 2))
  const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/zip' })
  return { blob, fileName: backupFileName(board) }
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Cria um quadro novo a partir de um backup. Nada no aparelho é sobrescrito. */
export async function importBoard(file: Blob): Promise<Board> {
  const JSZip = await loadZip()
  let zip: Awaited<ReturnType<typeof JSZip.loadAsync>>
  try {
    zip = await JSZip.loadAsync(file)
  } catch {
    throw new BackupError('Este arquivo não é um ZIP válido.')
  }
  const metaFile = zip.file('board.json')
  if (!metaFile) throw new BackupError('Este ZIP não é um backup de quadro.')
  let meta: BackupFile
  try {
    meta = JSON.parse(await metaFile.async('string'))
  } catch {
    throw new BackupError('O arquivo board.json está corrompido.')
  }
  if (meta.format !== FORMAT || !meta.board || !Array.isArray(meta.images)) {
    throw new BackupError('Este ZIP não é um backup de quadro.')
  }
  if (meta.version > VERSION) {
    throw new BackupError('Backup feito numa versão mais nova do app. Atualize o app e tente de novo.')
  }

  // Categoria: reaproveita pelo nome ou cria.
  const catName = String(meta.board.category || 'Sem categoria').trim()
  const categories = await db.categories.toArray()
  const category =
    categories.find((c) => c.name.toLowerCase() === catName.toLowerCase()) ?? (await createCategory(catName))

  const images: Omit<BoardImage, 'id' | 'boardId' | 'z' | 'createdAt'>[] = []
  const order: number[] = []
  for (const m of meta.images) {
    const entry = typeof m.file === 'string' ? zip.file(m.file) : null
    if (!entry || !isNum(m.width) || !isNum(m.height) || !isNum(m.x) || !isNum(m.y) || !isNum(m.scale)) continue
    const raw = await entry.async('blob')
    const mimeType = isMediaType(m.mimeType) ? m.mimeType : 'image/png'
    images.push({
      blob: new Blob([raw], { type: mimeType }),
      mimeType,
      width: m.width,
      height: m.height,
      x: m.x,
      y: m.y,
      scale: m.scale,
      rotation: isNum(m.rotation) ? m.rotation : 0,
      flipX: !!m.flipX,
      locked: !!m.locked,
      grayscale: !!m.grayscale,
      ...(m.crop && isNum(m.crop.x) && isNum(m.crop.width) ? { crop: m.crop } : {}),
    })
    order.push(isNum(m.z) ? m.z : order.length)
  }
  if (meta.images.length && !images.length) throw new BackupError('Nenhuma imagem ou vídeo do backup pôde ser lido.')

  // addImages numera z na ordem recebida: ordena pelo z original.
  const sorted = images.map((img, i) => ({ img, z: order[i] })).sort((a, b) => a.z - b.z)

  const board = await createBoard(String(meta.board.name || 'Quadro importado'), category.id)
  const v = meta.board.view
  if (sorted.length) await addImages(board.id, sorted.map((s) => s.img))
  const thumbEntry = zip.file('thumbnail.jpg')
  const thumbnail = thumbEntry ? new Blob([await thumbEntry.async('blob')], { type: 'image/jpeg' }) : undefined
  await db.boards.update(board.id, {
    ...(v && isNum(v.x) && isNum(v.y) && isNum(v.scale) ? { view: v } : {}),
    ...(thumbnail ? { thumbnail } : {}),
  })
  return (await db.boards.get(board.id))!
}

/** Baixa o arquivo (no Android vai para a pasta Downloads). */
export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
