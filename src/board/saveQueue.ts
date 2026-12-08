import { db, type BoardImage, type BoardView } from '../db/db'
import { updateImages } from '../db/repo'

const SAVE_DELAY = 400
const THUMB_DELAY = 1500

/**
 * Junta as mudanças do canvas e grava no IndexedDB com debounce,
 * para não escrever no banco a cada quadro de animação.
 */
export class SaveQueue {
  private images = new Map<string, Partial<BoardImage>>()
  private view: BoardView | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private thumbTimer: ReturnType<typeof setTimeout> | undefined
  private thumbDirty = false
  private boardId: string
  private makeThumbnail: () => Promise<Blob | null>

  constructor(boardId: string, makeThumbnail: () => Promise<Blob | null>) {
    this.boardId = boardId
    this.makeThumbnail = makeThumbnail
  }

  image(id: string, changes: Partial<BoardImage>) {
    this.images.set(id, { ...this.images.get(id), ...changes })
    this.schedule()
    this.contentChanged()
  }

  setView(view: BoardView) {
    this.view = view
    this.schedule()
  }

  /** Algo visível mudou: gera nova miniatura daqui a pouco. */
  contentChanged() {
    this.thumbDirty = true
    clearTimeout(this.thumbTimer)
    this.thumbTimer = setTimeout(() => void this.saveThumbnail(), THUMB_DELAY)
  }

  private schedule() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), SAVE_DELAY)
  }

  async flush() {
    clearTimeout(this.timer)
    const images = [...this.images].map(([id, changes]) => ({ id, changes }))
    const view = this.view
    this.images.clear()
    this.view = null
    if (images.length) await updateImages(images)
    if (images.length || view) {
      await db.boards.update(this.boardId, {
        ...(view ? { view } : {}),
        ...(images.length ? { updatedAt: Date.now() } : {}),
      })
    }
  }

  async saveThumbnail(blob?: Promise<Blob | null>) {
    clearTimeout(this.thumbTimer)
    if (!this.thumbDirty) return
    this.thumbDirty = false
    try {
      const thumb = await (blob ?? this.makeThumbnail())
      await db.boards.update(this.boardId, { thumbnail: thumb ?? undefined })
    } catch {
      this.thumbDirty = true
    }
  }

  get hasPendingThumbnail() {
    return this.thumbDirty
  }
}
