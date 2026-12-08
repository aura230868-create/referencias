import { db, type Board, type BoardImage, type Category } from './db'

const now = () => Date.now()

// ---------- Categorias ----------

export async function listCategories(): Promise<Category[]> {
  return db.categories.orderBy('order').toArray()
}

export async function createCategory(name: string): Promise<Category> {
  const last = await db.categories.orderBy('order').last()
  const category: Category = { id: crypto.randomUUID(), name: name.trim(), order: (last?.order ?? -1) + 1 }
  await db.categories.add(category)
  return category
}

// ---------- Quadros ----------

export async function createBoard(name: string, categoryId: string): Promise<Board> {
  const board: Board = {
    id: crypto.randomUUID(),
    name: name.trim(),
    categoryId,
    createdAt: now(),
    updatedAt: now(),
    imageCount: 0,
    view: { x: 0, y: 0, scale: 1 },
  }
  await db.boards.add(board)
  return board
}

export async function updateBoard(id: string, changes: Partial<Omit<Board, 'id'>>): Promise<void> {
  await db.boards.update(id, { ...changes, updatedAt: now() })
}

/** Exclui o quadro e todas as imagens dele. */
export async function deleteBoard(id: string): Promise<void> {
  await db.transaction('rw', db.boards, db.images, async () => {
    await db.images.where('boardId').equals(id).delete()
    await db.boards.delete(id)
  })
}

// ---------- Imagens ----------

export async function listBoardImages(boardId: string): Promise<BoardImage[]> {
  return db.images.where('[boardId+z]').between([boardId, -Infinity], [boardId, Infinity]).toArray()
}

export async function addImages(
  boardId: string,
  items: Omit<BoardImage, 'id' | 'boardId' | 'z' | 'createdAt'>[],
): Promise<BoardImage[]> {
  return db.transaction('rw', db.boards, db.images, async () => {
    const top = await db.images.where('[boardId+z]').between([boardId, -Infinity], [boardId, Infinity]).last()
    let z = (top?.z ?? 0) + 1
    const created: BoardImage[] = items.map((item) => ({
      ...item,
      id: crypto.randomUUID(),
      boardId,
      z: z++,
      createdAt: now(),
    }))
    await db.images.bulkAdd(created)
    const count = await db.images.where('boardId').equals(boardId).count()
    await db.boards.update(boardId, { imageCount: count, updatedAt: now() })
    return created
  })
}

export async function updateImages(updates: { id: string; changes: Partial<BoardImage> }[]): Promise<void> {
  await db.images.bulkUpdate(updates.map(({ id, changes }) => ({ key: id, changes })))
}

export async function deleteImage(image: BoardImage): Promise<void> {
  await db.transaction('rw', db.boards, db.images, async () => {
    await db.images.delete(image.id)
    const count = await db.images.where('boardId').equals(image.boardId).count()
    await db.boards.update(image.boardId, { imageCount: count, updatedAt: now() })
  })
}
