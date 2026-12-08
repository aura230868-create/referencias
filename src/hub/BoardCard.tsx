import { useEffect, useRef, useState } from 'react'
import { Download, Image as ImageIcon, MoreVertical, Pencil, Trash2 } from 'lucide-react'
import type { Board } from '../db/db'
import { useObjectUrl } from '../lib/useObjectUrl'

interface Props {
  board: Board
  categoryName: string
  onOpen: () => void
  onEdit: () => void
  onExport: () => void
  onDelete: () => void
}

export default function BoardCard({ board, categoryName, onOpen, onEdit, onExport, onDelete }: Props) {
  const thumb = useObjectUrl(board.thumbnail)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    const close = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [menuOpen])

  return (
    <article className="relative overflow-hidden rounded-2xl border border-line bg-panel">
      <button onClick={onOpen} className="block w-full text-left" aria-label={`Abrir quadro ${board.name}`}>
        <div className="flex aspect-[4/3] items-center justify-center bg-[#0f0f0f]">
          {thumb ? (
            <img src={thumb} alt="" className="size-full object-cover" draggable={false} />
          ) : (
            <ImageIcon className="size-8 text-neutral-700" aria-hidden />
          )}
        </div>
        <div className="p-3 pr-12">
          <h2 className="truncate text-sm font-medium text-neutral-100">{board.name}</h2>
          <p className="mt-0.5 truncate text-xs text-neutral-500">
            {categoryName} · {board.imageCount} {board.imageCount === 1 ? 'imagem' : 'imagens'}
          </p>
        </div>
      </button>

      <div ref={menuRef} className="absolute right-1 bottom-1">
        <button
          onClick={() => setMenuOpen((o) => !o)}
          className="flex size-11 items-center justify-center rounded-xl text-neutral-400 active:bg-panel-2"
          aria-label={`Opções do quadro ${board.name}`}
          aria-expanded={menuOpen}
        >
          <MoreVertical className="size-5" />
        </button>
        {menuOpen && (
          <div className="absolute right-0 bottom-12 z-10 w-40 overflow-hidden rounded-xl border border-line bg-panel-2 py-1 shadow-xl">
            <MenuItem icon={<Pencil className="size-4" />} label="Editar" onClick={() => (setMenuOpen(false), onEdit())} />
            <MenuItem
              icon={<Download className="size-4" />}
              label="Exportar (ZIP)"
              onClick={() => (setMenuOpen(false), onExport())}
            />
            <MenuItem
              icon={<Trash2 className="size-4" />}
              label="Excluir"
              danger
              onClick={() => (setMenuOpen(false), onDelete())}
            />
          </div>
        )}
      </div>
    </article>
  )
}

function MenuItem(props: { icon: React.ReactNode; label: string; danger?: boolean; onClick: () => void }) {
  return (
    <button
      onClick={props.onClick}
      className={`flex h-11 w-full items-center gap-3 px-4 text-sm active:bg-line ${
        props.danger ? 'text-red-400' : 'text-neutral-200'
      }`}
    >
      {props.icon}
      {props.label}
    </button>
  )
}
