import { useState } from 'react'
import { Plus } from 'lucide-react'
import type { Board, Category } from '../db/db'
import { createBoard, createCategory, updateBoard } from '../db/repo'
import Modal from '../ui/Modal'

interface Props {
  /** Ausente = criar novo quadro. */
  board?: Board
  categories: Category[]
  defaultCategoryId?: string
  onClose: () => void
  onCreated: (id: string) => void
}

export default function BoardDialog({ board, categories, defaultCategoryId, onClose, onCreated }: Props) {
  const [name, setName] = useState(board?.name ?? '')
  const [categoryId, setCategoryId] = useState(board?.categoryId ?? defaultCategoryId ?? '')
  const [newCategory, setNewCategory] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setError('Dê um nome ao quadro.')
    let catId = categoryId
    setBusy(true)
    try {
      if (newCategory !== null) {
        const trimmed = newCategory.trim()
        if (!trimmed) {
          setBusy(false)
          return setError('Digite o nome da nova categoria.')
        }
        const existing = categories.find((c) => c.name.toLowerCase() === trimmed.toLowerCase())
        catId = existing ? existing.id : (await createCategory(trimmed)).id
      }
      if (!catId) {
        setBusy(false)
        return setError('Escolha uma categoria.')
      }
      if (board) {
        await updateBoard(board.id, { name: name.trim(), categoryId: catId })
        onClose()
      } else {
        const created = await createBoard(name, catId)
        onCreated(created.id)
      }
    } catch {
      setBusy(false)
      setError('Não foi possível salvar. Tente de novo.')
    }
  }

  return (
    <Modal title={board ? 'Editar quadro' : 'Novo quadro'} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <label className="mb-1 block text-sm text-neutral-400" htmlFor="board-name">
          Nome
        </label>
        <input
          id="board-name"
          autoFocus
          value={name}
          maxLength={80}
          onChange={(e) => (setName(e.target.value), setError(''))}
          placeholder="Ex.: Mãos em escorço"
          className="mb-4 h-11 w-full rounded-xl border border-line bg-canvas px-3 text-base text-neutral-100 outline-none focus:border-neutral-400"
        />

        <span className="mb-2 block text-sm text-neutral-400">Categoria</span>
        <div className="mb-2 flex flex-wrap gap-2">
          {categories.map((c) => {
            const active = newCategory === null && categoryId === c.id
            return (
              <button
                type="button"
                key={c.id}
                onClick={() => (setCategoryId(c.id), setNewCategory(null), setError(''))}
                aria-pressed={active}
                className={`h-11 rounded-full border px-4 text-sm ${
                  active ? 'border-neutral-100 bg-neutral-100 text-neutral-900' : 'border-line text-neutral-300'
                }`}
              >
                {c.name}
              </button>
            )
          })}
          <button
            type="button"
            onClick={() => (setNewCategory(''), setError(''))}
            aria-pressed={newCategory !== null}
            className={`flex h-11 items-center gap-1 rounded-full border border-dashed px-4 text-sm ${
              newCategory !== null ? 'border-neutral-100 text-neutral-100' : 'border-line text-neutral-400'
            }`}
          >
            <Plus className="size-4" aria-hidden />
            Nova
          </button>
        </div>
        {newCategory !== null && (
          <input
            autoFocus
            value={newCategory}
            maxLength={40}
            onChange={(e) => (setNewCategory(e.target.value), setError(''))}
            placeholder="Nome da nova categoria"
            aria-label="Nome da nova categoria"
            className="mb-2 h-11 w-full rounded-xl border border-line bg-canvas px-3 text-base text-neutral-100 outline-none focus:border-neutral-400"
          />
        )}

        <p className="min-h-5 text-sm text-red-400" role="alert">
          {error}
        </p>

        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-11 rounded-xl px-4 text-sm text-neutral-300 active:bg-panel-2">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="h-11 rounded-xl bg-neutral-100 px-5 text-sm font-medium text-neutral-900 disabled:opacity-50"
          >
            {board ? 'Salvar' : 'Criar e abrir'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
