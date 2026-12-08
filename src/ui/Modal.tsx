import { useEffect, type ReactNode } from 'react'
import { useKeyboardInset } from '../lib/useKeyboardInset'

/** Janela modal simples, que fecha com Esc ou tocando fora, e sobe junto com o teclado. */
export default function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const keyboard = useKeyboardInset()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-x-0 top-0 z-50 flex items-end justify-center bg-black/60 sm:items-center"
      // Ocupa só a área visível acima do teclado.
      style={{ height: `calc(100dvh - ${keyboard}px)` }}
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-md overflow-y-auto overscroll-contain rounded-t-2xl border border-line bg-panel p-5 sm:rounded-2xl"
        style={{
          maxHeight: '100%',
          paddingBottom: keyboard ? '1.25rem' : 'max(1.25rem, env(safe-area-inset-bottom))',
        }}
      >
        <h2 className="mb-4 text-lg font-medium">{title}</h2>
        {children}
      </div>
    </div>
  )
}
