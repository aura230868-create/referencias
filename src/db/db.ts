import Dexie, { type EntityTable } from 'dexie'

/** Categoria de quadros (ex.: "Anatomia", "Iluminação"). */
export interface Category {
  id: string
  name: string
  order: number
}

/** Estado da câmera do canvas, salvo por quadro. */
export interface BoardView {
  x: number
  y: number
  scale: number
}

/** Um quadro de referências. */
export interface Board {
  id: string
  name: string
  categoryId: string
  createdAt: number
  updatedAt: number
  imageCount: number
  /** Miniatura gerada a partir do canvas, para o card do Hub. */
  thumbnail?: Blob
  view: BoardView
}

/** Área visível da imagem, em pixels da imagem original. */
export interface CropRect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Uma referência posicionada dentro de um quadro: imagem ou vídeo.
 * O tipo vem do mimeType (video/* = vídeo), por isso não há migração do banco.
 */
export interface BoardImage {
  id: string
  boardId: string
  /** Arquivo original (nunca é alterado). */
  blob: Blob
  mimeType: string
  /** Dimensões naturais da imagem ou do vídeo, em pixels. */
  width: number
  height: number
  /** Corte não destrutivo. Ausente = imagem inteira. */
  crop?: CropRect
  /** Transformação no canvas. x/y = centro da área visível. */
  x: number
  y: number
  scale: number
  rotation: number
  flipX: boolean
  /** Ordem de empilhamento: maior = mais à frente. */
  z: number
  locked: boolean
  grayscale: boolean
  createdAt: number
}

export const isVideo = (item: Pick<BoardImage, 'mimeType'>) => item.mimeType.startsWith('video/')

/** GIF pode ser animado: o canvas só desenha o primeiro frame, então o navegador exibe o próprio <img>. */
export const isGif = (item: Pick<BoardImage, 'mimeType'>) => item.mimeType === 'image/gif'

/** Referências exibidas por um elemento HTML sob o canvas (ver board/videoOverlay.ts). */
export const usesOverlay = (item: Pick<BoardImage, 'mimeType'>) => isVideo(item) || isGif(item)

/** O que o canvas desenha para cada referência. */
export type Media = HTMLImageElement | HTMLVideoElement

export class ReferenciasDB extends Dexie {
  categories!: EntityTable<Category, 'id'>
  boards!: EntityTable<Board, 'id'>
  images!: EntityTable<BoardImage, 'id'>

  constructor() {
    super('referencias')
    this.version(1).stores({
      categories: 'id, order',
      boards: 'id, categoryId, updatedAt',
      images: 'id, boardId, [boardId+z]',
    })

    this.on('populate', (tx) => {
      const defaults = ['Anatomia', 'Iluminação', 'Paletas', 'Cenários']
      return tx.table('categories').bulkAdd(
        defaults.map((name, order) => ({ id: crypto.randomUUID(), name, order })),
      )
    })
  }
}

export const db = new ReferenciasDB()

/** Pede ao navegador para não apagar os dados quando faltar espaço. */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}
