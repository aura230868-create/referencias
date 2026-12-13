import { useCallback, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { FolderInput, LayoutGrid, Loader2, Plus } from 'lucide-react'
import { db, type Board } from '../db/db'
import { deleteBoard } from '../db/repo'
import { BackupError, downloadBlob, exportBoard, importBoard } from '../lib/backup'
import { goToBoard } from '../lib/useHashRoute'
import BoardCard from './BoardCard'
import BoardDialog from './BoardDialog'
import ConfirmDialog from '../ui/ConfirmDialog'

const ALL = 'all'
const FILTER_KEY = 'hub.filter'

type Dialog = { kind: 'create' } | { kind: 'edit'; board: Board } | { kind: 'delete'; board: Board } | null

export default function Hub() {
  const categories = useLiveQuery(() => db.categories.orderBy('order').toArray(), [])
  const boards = useLiveQuery(() => db.boards.orderBy('updatedAt').reverse().toArray(), [])
  const [filter, setFilterState] = useState(() => localStorage.getItem(FILTER_KEY) ?? ALL)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const importInput = useRef<HTMLInputElement>(null)

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 3500)
  }, [])

  const onExport = async (board: Board) => {
    setBusy(`Exportando "${board.name}"…`)
    try {
      const { blob, fileName } = await exportBoard(board.id)
      downloadBlob(blob, fileName)
      showToast(`Backup salvo: ${fileName}`)
    } catch (err) {
      showToast(err instanceof BackupError ? err.message : 'Não foi possível exportar.')
    } finally {
      setBusy(null)
    }
  }

  const onImport = async (files: File[]) => {
    if (!files.length) return
    let ok = 0
    const errors: string[] = []
    for (const file of files) {
      setBusy(`Importando ${file.name}…`)
      try {
        await importBoard(file)
        ok++
      } catch (err) {
        errors.push(`${file.name}: ${err instanceof BackupError ? err.message : 'erro ao importar.'}`)
      }
    }
    setBusy(null)
    if (ok) setFilter(ALL)
    if (errors.length) showToast(errors.join(' '))
    else showToast(ok === 1 ? 'Quadro importado.' : `${ok} quadros importados.`)
  }

  const setFilter = (f: string) => {
    setFilterState(f)
    localStorage.setItem(FILTER_KEY, f)
  }

  const categoryName = useMemo(() => new Map(categories?.map((c) => [c.id, c.name])), [categories])
  // Se a categoria filtrada não existe mais, volta para "Todas".
  const activeFilter = filter !== ALL && categories && !categoryName.has(filter) ? ALL : filter
  const visible = boards?.filter((b) => activeFilter === ALL || b.categoryId === activeFilter)
  const countBy = (id: string) => boards?.filter((b) => b.categoryId === id).length ?? 0

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-canvas" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <header className="flex items-center justify-between gap-3 px-4 pt-4 pb-2 sm:px-6">
        <h1 className="text-xl font-medium">Referências</h1>
        <div className="flex items-center gap-2">
          <button
            onClick={() => importInput.current?.click()}
            disabled={!!busy}
            title="Importar quadro de um backup .zip"
            className="flex h-11 items-center gap-2 rounded-xl border border-line px-3 text-sm text-neutral-200 active:bg-panel-2 disabled:opacity-50"
          >
            <FolderInput className="size-5" aria-hidden />
            <span className="hidden sm:inline">Importar</span>
            <span className="sr-only sm:hidden">Importar quadro</span>
          </button>
          <button
            onClick={() => setDialog({ kind: 'create' })}
            className="flex h-11 items-center gap-2 rounded-xl bg-neutral-100 px-4 text-sm font-medium text-neutral-900 active:bg-neutral-300"
          >
            <Plus className="size-5" aria-hidden />
            Novo quadro
          </button>
        </div>
        <input
          ref={importInput}
          type="file"
          accept=".zip,application/zip,application/x-zip-compressed"
          multiple
          hidden
          onChange={(e) => {
            const files = [...(e.target.files ?? [])]
            e.target.value = ''
            void onImport(files)
          }}
        />
      </header>

      <nav className="no-scrollbar flex gap-2 overflow-x-auto px-4 py-2 sm:px-6" aria-label="Filtrar por categoria">
        <FilterChip label="Todas" count={boards?.length ?? 0} active={activeFilter === ALL} onClick={() => setFilter(ALL)} />
        {categories?.map((c) => (
          <FilterChip
            key={c.id}
            label={c.name}
            count={countBy(c.id)}
            active={activeFilter === c.id}
            onClick={() => setFilter(c.id)}
          />
        ))}
      </nav>

      <section className="flex-1 px-4 pt-2 pb-8 sm:px-6">
        {visible && visible.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-3 py-20 text-center text-neutral-500">
            <LayoutGrid className="size-10" aria-hidden />
            <p className="text-sm">
              {boards?.length ? 'Nenhum quadro nesta categoria.' : 'Nenhum quadro ainda. Crie o primeiro.'}
            </p>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {visible?.map((b) => (
            <BoardCard
              key={b.id}
              board={b}
              categoryName={categoryName.get(b.categoryId) ?? 'Sem categoria'}
              onOpen={() => goToBoard(b.id)}
              onEdit={() => setDialog({ kind: 'edit', board: b })}
              onExport={() => void onExport(b)}
              onDelete={() => setDialog({ kind: 'delete', board: b })}
            />
          ))}
        </div>
      </section>

      {(dialog?.kind === 'create' || dialog?.kind === 'edit') && categories && (
        <BoardDialog
          board={dialog.kind === 'edit' ? dialog.board : undefined}
          categories={categories}
          defaultCategoryId={activeFilter !== ALL ? activeFilter : categories[0]?.id}
          onClose={() => setDialog(null)}
          onCreated={(id) => goToBoard(id)}
        />
      )}

      {(busy || toast) && (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4">
          <div role="status" className="flex max-w-md items-center gap-2 rounded-xl bg-neutral-100 px-4 py-2 text-sm text-neutral-900 shadow-xl">
            {busy && <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />}
            {busy ?? toast}
          </div>
        </div>
      )}

      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title="Excluir quadro?"
          message={`"${dialog.board.name}" ${
            dialog.board.imageCount === 0
              ? 'será apagado'
              : dialog.board.imageCount === 1
                ? 'e sua referência serão apagados'
                : `e suas ${dialog.board.imageCount} referências serão apagados`
          } deste aparelho. Isso não pode ser desfeito.`}
          confirmLabel="Excluir"
          danger
          onCancel={() => setDialog(null)}
          onConfirm={async () => {
            await deleteBoard(dialog.board.id)
            setDialog(null)
          }}
        />
      )}
    </main>
  )
}

function FilterChip(props: { label: string; count: number; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={props.onClick}
      aria-pressed={props.active}
      className={`flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm ${
        props.active
          ? 'border-neutral-100 bg-neutral-100 text-neutral-900'
          : 'border-line bg-panel text-neutral-300 active:bg-panel-2'
      }`}
    >
      {props.label}
      <span className="text-neutral-500">{props.count}</span>
    </button>
  )
}
