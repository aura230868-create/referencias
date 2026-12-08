import { useState } from 'react'
import Modal from './Modal'

interface Props {
  title: string
  message: string
  confirmLabel: string
  danger?: boolean
  onCancel: () => void
  onConfirm: () => Promise<void> | void
}

export default function ConfirmDialog({ title, message, confirmLabel, danger, onCancel, onConfirm }: Props) {
  const [busy, setBusy] = useState(false)
  return (
    <Modal title={title} onClose={onCancel}>
      <p className="mb-6 text-sm text-neutral-400">{message}</p>
      <div className="flex justify-end gap-2">
        <button onClick={onCancel} className="h-11 rounded-xl px-4 text-sm text-neutral-300 active:bg-panel-2">
          Cancelar
        </button>
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await onConfirm()
          }}
          className={`h-11 rounded-xl px-4 text-sm font-medium disabled:opacity-50 ${
            danger ? 'bg-red-500 text-white active:bg-red-600' : 'bg-neutral-100 text-neutral-900'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  )
}
