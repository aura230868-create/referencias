import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  BringToFront,
  Check,
  ClipboardPaste,
  Contrast,
  Copy,
  Crop,
  EyeOff,
  FlipHorizontal2,
  Hand,
  ImagePlus,
  Loader2,
  Lock,
  LockOpen,
  Maximize,
  Pipette,
  RotateCcw,
  SendToBack,
  Trash2,
  X,
} from 'lucide-react'
import { db, type Board, type BoardImage } from '../db/db'
import { addImages, deleteImage, listBoardImages } from '../db/repo'
import { goToHub } from '../lib/useHashRoute'
import BoardCanvas, { type CanvasApi } from './BoardCanvas'
import type { CropEditorApi } from './CropEditor'
import { ClipboardError, imagesFromPasteEvent, layoutNew, prepareImage, readClipboardImages } from './imageImport'
import { SaveQueue } from './saveQueue'

type Loaded = { board: Board; items: BoardImage[] } | 'missing' | null

const GRAY_KEY = 'board.grayscale'

export default function BoardScreen({ boardId }: { boardId: string }) {
  const [loaded, setLoaded] = useState<Loaded>(null)

  useEffect(() => {
    let alive = true
    Promise.all([db.boards.get(boardId), listBoardImages(boardId)]).then(([board, items]) => {
      if (alive) setLoaded(board ? { board, items } : 'missing')
    })
    return () => {
      alive = false
    }
  }, [boardId])

  if (loaded === null) return <main className="h-full bg-canvas" />
  if (loaded === 'missing') {
    return (
      <main className="flex h-full flex-col items-center justify-center gap-4 bg-canvas text-sm text-neutral-400">
        Este quadro não existe mais.
        <button onClick={goToHub} className="h-11 rounded-xl bg-panel-2 px-4 text-neutral-200">
          Voltar aos quadros
        </button>
      </main>
    )
  }
  return <Workspace board={loaded.board} initialItems={loaded.items} />
}

function Workspace({ board, initialItems }: { board: Board; initialItems: BoardImage[] }) {
  const [items, setItems] = useState(initialItems)
  const [elements, setElements] = useState(() => new Map<string, HTMLImageElement>())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [handMode, setHandMode] = useState(false)
  const [croppingId, setCroppingId] = useState<string | null>(null)
  const [grayscale, setGrayscale] = useState(() => localStorage.getItem(GRAY_KEY) === '1')
  const [pickerMode, setPickerMode] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [focusMode, setFocusMode] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const cropApiRef = useRef<CropEditorApi | null>(null)
  const apiRef = useRef<CanvasApi | null>(null)
  const urls = useRef(new Map<string, string>())
  const pending = useRef(new Set<HTMLImageElement>())
  const fileInput = useRef<HTMLInputElement>(null)
  /** Ponto do quadro onde as imagens da galeria devem entrar (vindo do toque longo). */
  const fileAnchor = useRef<{ x: number; y: number } | undefined>(undefined)
  /** Menu do toque longo: posição na tela + ponto correspondente no quadro. */
  const [pressMenu, setPressMenu] = useState<{ x: number; y: number; world: { x: number; y: number } } | null>(null)
  const needsFit = useRef(initialItems.length > 0 && board.view.x === 0 && board.view.y === 0 && board.view.scale === 1)

  const [queue] = useState(() => new SaveQueue(board.id, () => apiRef.current?.captureThumbnail() ?? Promise.resolve(null)))

  const selected = items.find((i) => i.id === selectedId)

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 2600)
  }, [])

  // Carrega cada Blob num <img> para o Konva desenhar.
  useEffect(() => {
    for (const item of items) {
      if (urls.current.has(item.id)) continue
      const url = URL.createObjectURL(item.blob)
      urls.current.set(item.id, url)
      const img = new Image()
      pending.current.add(img)
      img.onload = () => {
        pending.current.delete(img)
        setElements((prev) => new Map(prev).set(item.id, img))
      }
      img.onerror = () => pending.current.delete(img)
      img.src = url
    }
  }, [items])

  // Primeira abertura de um quadro com imagens: enquadra tudo.
  useEffect(() => {
    if (needsFit.current && items.length && elements.size >= items.length) {
      needsFit.current = false
      requestAnimationFrame(() => apiRef.current?.fitToScreen(false))
    }
  }, [elements, items.length])

  // Ao sair: grava pendências e libera memória.
  useEffect(() => {
    const map = urls.current
    const loading = pending.current
    const save = () => {
      void queue.flush()
      void queue.saveThumbnail()
    }
    const onHide = () => document.visibilityState === 'hidden' && save()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', save)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', save)
      void queue.flush()
      // Cancela carregamentos em andamento antes de liberar as URLs.
      loading.forEach((img) => {
        img.onload = img.onerror = null
        img.removeAttribute('src')
      })
      loading.clear()
      map.forEach((u) => URL.revokeObjectURL(u))
      map.clear()
    }
  }, [queue])

  const importBlobs = useCallback(
    async (blobs: Blob[], anchor?: { x: number; y: number }) => {
      const api = apiRef.current
      if (!blobs.length || !api) return
      setBusy(blobs.length === 1 ? 'Importando imagem…' : `Importando ${blobs.length} imagens…`)
      try {
        const prepared = []
        for (const b of blobs) {
          const p = await prepareImage(b)
          if (p) prepared.push(p)
        }
        if (!prepared.length) {
          showToast('Nenhuma imagem válida encontrada.')
          return
        }
        const placed = layoutNew(prepared, api.getView(), api.getViewportSize(), anchor)
        const created = await addImages(board.id, placed)
        setItems((prev) => [...prev, ...created])
        queue.contentChanged()
        if (prepared.length < blobs.length) showToast(`${blobs.length - prepared.length} arquivo(s) ignorado(s).`)
      } catch {
        showToast('Não foi possível importar. Tente de novo.')
      } finally {
        setBusy(null)
      }
    },
    [board.id, queue, showToast],
  )

  const pasteFromButton = async (anchor?: { x: number; y: number }) => {
    try {
      await importBlobs(await readClipboardImages(), anchor)
    } catch (err) {
      const reason = err instanceof ClipboardError ? err.reason : 'empty'
      showToast(
        reason === 'denied'
          ? 'Permita o acesso à área de transferência para colar.'
          : reason === 'unsupported'
            ? 'Este navegador não permite colar por botão. Use Ctrl+V.'
            : 'Nenhuma imagem na área de transferência.',
      )
    }
  }

  const onItemChange = useCallback(
    (id: string, changes: Partial<BoardImage>) => {
      setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...changes } : i)))
      queue.image(id, changes)
    },
    [queue],
  )

  const removeSelected = useCallback(async () => {
    const item = items.find((i) => i.id === selectedId)
    if (!item) return
    setSelectedId(null)
    setItems((prev) => prev.filter((i) => i.id !== item.id))
    setElements((prev) => {
      const next = new Map(prev)
      next.delete(item.id)
      return next
    })
    const url = urls.current.get(item.id)
    if (url) {
      URL.revokeObjectURL(url)
      urls.current.delete(item.id)
    }
    await deleteImage(item)
    queue.contentChanged()
  }, [items, selectedId, queue])

  // ---------- Ações da imagem selecionada ----------

  const flip = () => selected && onItemChange(selected.id, { flipX: !selected.flipX })
  const toggleLock = () => selected && onItemChange(selected.id, { locked: !selected.locked })
  const toggleImageGray = () => selected && onItemChange(selected.id, { grayscale: !selected.grayscale })
  const bringToFront = () => {
    if (!selected) return
    const max = Math.max(...items.map((i) => i.z))
    if (selected.z < max || items.filter((i) => i.z === max).length > 1) onItemChange(selected.id, { z: max + 1 })
  }
  const sendToBack = () => {
    if (!selected) return
    const min = Math.min(...items.map((i) => i.z))
    if (selected.z > min || items.filter((i) => i.z === min).length > 1) onItemChange(selected.id, { z: min - 1 })
  }

  // ---------- Corte ----------

  const startCrop = () => {
    if (!selected || selected.locked) return
    setHandMode(false)
    setPickerMode(false)
    setCroppingId(selected.id)
  }
  const applyCrop = useCallback(() => {
    const result = cropApiRef.current?.commit()
    if (croppingId && result) onItemChange(croppingId, result)
    setCroppingId(null)
  }, [croppingId, onItemChange])
  const cancelCrop = () => setCroppingId(null)

  // ---------- Ferramentas de estudo ----------

  const toggleGrayscale = () =>
    setGrayscale((g) => {
      localStorage.setItem(GRAY_KEY, g ? '0' : '1')
      return !g
    })

  const togglePicker = () => {
    setPickerMode((p) => !p)
    setPicked(null)
    setHandMode(false)
    setSelectedId(null)
  }

  const copyHex = useCallback(
    async (hex: string) => {
      try {
        await navigator.clipboard.writeText(hex)
        showToast(`${hex} copiado`)
      } catch {
        showToast('Não foi possível copiar. Toque no código para tentar de novo.')
      }
    },
    [showToast],
  )

  const onPick = useCallback(
    (hex: string, final: boolean) => {
      setPicked(hex)
      if (final) void copyHex(hex)
    },
    [copyHex],
  )

  // Ctrl+V e atalhos de teclado.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const blobs = imagesFromPasteEvent(e)
      if (blobs.length) {
        e.preventDefault()
        void importBlobs(blobs)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (pressMenu) {
        if (e.key === 'Escape') setPressMenu(null)
        return
      }
      if (croppingId) {
        if (e.key === 'Enter') applyCrop()
        else if (e.key === 'Escape') setCroppingId(null)
        return
      }
      if (e.key === 'Escape') {
        if (focusMode) setFocusMode(false)
        else if (pickerMode) setPickerMode(false)
        else setSelectedId(null)
      } else if (e.key === 'Delete' || e.key === 'Backspace') void removeSelected()
    }
    window.addEventListener('paste', onPaste)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('keydown', onKey)
    }
  }, [importBlobs, removeSelected, croppingId, applyCrop, focusMode, pickerMode, pressMenu])

  const openGallery = (anchor?: { x: number; y: number }) => {
    fileAnchor.current = anchor
    fileInput.current?.click()
  }

  const showUi = !focusMode

  return (
    <main
      className="relative h-full overflow-hidden bg-canvas"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        void importBlobs([...e.dataTransfer.files])
      }}
    >
      <BoardCanvas
        items={items}
        elements={elements}
        initialView={board.view}
        selectedId={focusMode ? null : selectedId}
        handMode={handMode}
        croppingId={croppingId}
        cropApiRef={cropApiRef}
        grayscale={grayscale}
        pickerMode={pickerMode}
        onPick={onPick}
        apiRef={apiRef}
        onSelect={setSelectedId}
        onItemChange={onItemChange}
        onViewChange={(v) => queue.setView(v)}
        onUnmountCapture={(thumb) => {
          if (queue.hasPendingThumbnail) void queue.saveThumbnail(thumb)
        }}
        onLongPress={(screen, world) => setPressMenu({ ...screen, world })}
      />

      {/* Menu do toque longo no espaço vazio: colar / adicionar exatamente ali. */}
      {pressMenu && (
        <div
          className="absolute inset-0 z-20"
          onPointerDown={(e) => e.target === e.currentTarget && setPressMenu(null)}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div
            role="menu"
            className="absolute flex w-56 flex-col rounded-2xl border border-line bg-panel/95 p-1 shadow-2xl"
            style={pressMenuPosition(pressMenu)}
          >
            <button
              role="menuitem"
              onClick={() => {
                const anchor = pressMenu.world
                setPressMenu(null)
                void pasteFromButton(anchor)
              }}
              className="flex h-11 items-center gap-3 rounded-xl px-3 text-left text-sm text-neutral-100 active:bg-panel-2"
            >
              <ClipboardPaste className="size-5 text-neutral-400" aria-hidden />
              Colar aqui
            </button>
            <button
              role="menuitem"
              onClick={() => {
                const anchor = pressMenu.world
                setPressMenu(null)
                openGallery(anchor)
              }}
              className="flex h-11 items-center gap-3 rounded-xl px-3 text-left text-sm text-neutral-100 active:bg-panel-2"
            >
              <ImagePlus className="size-5 text-neutral-400" aria-hidden />
              Adicionar imagens aqui
            </button>
          </div>
        </div>
      )}

      {items.length === 0 && !busy && showUi && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-8 text-center text-sm text-neutral-500">
          <p className="max-w-xs leading-relaxed">
            Toque em <ImagePlus className="mx-1 inline size-4 align-text-bottom" aria-label="Adicionar imagens" /> para trazer imagens da
            galeria, ou segure num espaço vazio para colar uma imagem copiada.
          </p>
        </div>
      )}

      {/* Modo foco: só as imagens e um botão discreto para sair. */}
      {focusMode && (
        <button
          onClick={() => setFocusMode(false)}
          aria-label="Sair do modo foco"
          title="Sair do modo foco"
          className="absolute top-2 right-2 flex size-11 items-center justify-center rounded-xl text-neutral-400 opacity-30 active:opacity-100"
          style={{ marginTop: 'env(safe-area-inset-top)' }}
        >
          <EyeOff className="size-5" />
        </button>
      )}

      {showUi && (
        <>
          {/* Topo: voltar + nome / ferramentas de estudo */}
          <div
            className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2"
            style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}
          >
            <div className="pointer-events-auto flex min-w-0 items-center gap-1">
              <ToolButton label="Voltar aos quadros" onClick={goToHub}>
                <ArrowLeft className="size-5" />
              </ToolButton>
              <span className="truncate rounded-lg bg-panel/80 px-3 py-1.5 text-sm text-neutral-300">{board.name}</span>
            </div>
            <div className="pointer-events-auto flex shrink-0 items-center gap-1 rounded-2xl border border-line bg-panel/95 p-1">
              <ToolButton label="Preto e branco (quadro todo)" active={grayscale} onClick={toggleGrayscale}>
                <Contrast className="size-5" />
              </ToolButton>
              <ToolButton label="Conta-gotas" active={pickerMode} onClick={togglePicker} disabled={!!croppingId}>
                <Pipette className="size-5" />
              </ToolButton>
              <ToolButton label="Modo foco: esconder a interface" onClick={() => (setFocusMode(true), setPickerMode(false))}>
                <EyeOff className="size-5" />
              </ToolButton>
            </div>
          </div>

          {/* Amostra do conta-gotas */}
          {pickerMode && (
            <div className="pointer-events-none absolute inset-x-0 top-16 flex justify-center px-4" style={{ marginTop: 'env(safe-area-inset-top)' }}>
              <div className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-line bg-panel/95 p-2 pr-3 shadow-2xl">
                <div
                  className="size-11 rounded-xl border border-line"
                  style={{ background: picked ?? 'transparent' }}
                  aria-hidden
                />
                {picked ? (
                  <button
                    onClick={() => copyHex(picked)}
                    className="flex h-11 items-center gap-2 rounded-xl px-2 font-mono text-base text-neutral-100 active:bg-panel-2"
                    aria-label={`Copiar ${picked}`}
                  >
                    {picked}
                    <Copy className="size-4 text-neutral-400" aria-hidden />
                  </button>
                ) : (
                  <span className="text-sm text-neutral-400">Toque numa imagem para ler a cor</span>
                )}
              </div>
            </div>
          )}

          {/* Base: menu da imagem selecionada + barra principal */}
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 p-3"
            style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
          >
            {croppingId ? (
              <Bar>
                <ToolButton label="Restaurar imagem inteira" onClick={() => cropApiRef.current?.reset()}>
                  <RotateCcw className="size-5" />
                </ToolButton>
                <Divider />
                <ToolButton label="Cancelar corte" onClick={cancelCrop}>
                  <X className="size-5" />
                </ToolButton>
                <button
                  onClick={applyCrop}
                  className="flex h-11 items-center gap-2 rounded-xl bg-neutral-100 px-4 text-sm font-medium text-neutral-900 active:bg-neutral-300"
                >
                  <Check className="size-5" aria-hidden />
                  Aplicar corte
                </button>
              </Bar>
            ) : (
              <>
                {selected && !pickerMode && (
                  <Bar>
                    <ToolButton label="Espelhar horizontalmente" active={selected.flipX} onClick={flip}>
                      <FlipHorizontal2 className="size-5" />
                    </ToolButton>
                    <ToolButton label="Trazer para frente" onClick={bringToFront}>
                      <BringToFront className="size-5" />
                    </ToolButton>
                    <ToolButton label="Enviar para trás" onClick={sendToBack}>
                      <SendToBack className="size-5" />
                    </ToolButton>
                    <ToolButton label="Preto e branco (esta imagem)" active={selected.grayscale} onClick={toggleImageGray}>
                      <Contrast className="size-5" />
                    </ToolButton>
                    <ToolButton label="Cortar imagem" onClick={startCrop} disabled={selected.locked}>
                      <Crop className="size-5" />
                    </ToolButton>
                    <ToolButton
                      label={selected.locked ? 'Destravar posição' : 'Travar posição'}
                      active={selected.locked}
                      onClick={toggleLock}
                    >
                      {selected.locked ? <Lock className="size-5" /> : <LockOpen className="size-5" />}
                    </ToolButton>
                    <Divider />
                    <ToolButton label="Excluir imagem selecionada" danger onClick={removeSelected}>
                      <Trash2 className="size-5" />
                    </ToolButton>
                  </Bar>
                )}
                <Bar>
                  <ToolButton label="Adicionar imagens da galeria" onClick={() => openGallery()}>
                    <ImagePlus className="size-5" />
                  </ToolButton>
                  <ToolButton label="Colar imagem" onClick={() => void pasteFromButton()}>
                    <ClipboardPaste className="size-5" />
                  </ToolButton>
                  <ToolButton
                    label="Modo mão: mover o canvas"
                    active={handMode}
                    onClick={() => (setHandMode((h) => !h), setPickerMode(false))}
                  >
                    <Hand className="size-5" />
                  </ToolButton>
                  <ToolButton label="Enquadrar tudo" onClick={() => apiRef.current?.fitToScreen()}>
                    <Maximize className="size-5" />
                  </ToolButton>
                </Bar>
              </>
            )}
          </div>
        </>
      )}

      {(busy || toast) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-36 flex justify-center px-4">
          <div role="status" className="flex items-center gap-2 rounded-xl bg-neutral-100 px-4 py-2 text-sm text-neutral-900 shadow-xl">
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {busy ?? toast}
          </div>
        </div>
      )}

      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          const anchor = fileAnchor.current
          fileAnchor.current = undefined
          void importBlobs(files, anchor)
        }}
      />
    </main>
  )
}

/** Abre o menu junto ao dedo, sem sair da tela (abre para cima perto da base). */
function pressMenuPosition(p: { x: number; y: number }): React.CSSProperties {
  const W = 224 // w-56
  const H = 104 // 2 itens de 44px + bordas
  const GAP = 12
  const left = Math.min(Math.max(8, p.x - W / 2), window.innerWidth - W - 8)
  const below = p.y + GAP + H <= window.innerHeight - 8
  const top = below ? p.y + GAP : Math.max(8, p.y - GAP - H)
  return { left, top }
}

function Bar({ children }: { children: React.ReactNode }) {
  return (
    <div className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-2xl border border-line bg-panel/95 p-1 shadow-2xl no-scrollbar">
      {children}
    </div>
  )
}

function Divider() {
  return <div className="mx-1 h-6 w-px shrink-0 bg-line" />
}

function ToolButton(props: {
  label: string
  onClick: () => void
  active?: boolean
  danger?: boolean
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      onClick={props.onClick}
      aria-label={props.label}
      title={props.label}
      aria-pressed={props.active}
      disabled={props.disabled}
      className={`flex size-11 shrink-0 items-center justify-center rounded-xl disabled:opacity-30 ${
        props.active
          ? 'bg-neutral-100 text-neutral-900'
          : props.danger
            ? 'text-red-400 active:bg-panel-2'
            : 'text-neutral-300 hover:bg-panel-2 active:bg-panel-2'
      }`}
    >
      {props.children}
    </button>
  )
}
