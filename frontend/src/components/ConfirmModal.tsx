import { useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { AlertTriangle, X } from 'lucide-react'

interface Props {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export default function ConfirmModal({
  open, title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel',
  danger = false, onConfirm, onCancel,
}: Props) {
  const confirmRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (open) confirmRef.current?.focus()
  }, [open])

  // Close on Escape
  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, onCancel])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[200] flex items-center justify-center p-4"
          style={{ background: 'rgba(11, 17, 32, 0.6)', backdropFilter: 'blur(4px)' }}
          onClick={e => { if (e.target === e.currentTarget) onCancel() }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 8 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="bg-white rounded-2xl shadow-2xl border border-ink-100 w-full max-w-sm overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-start justify-between px-5 pt-5 pb-4">
              <div className="flex items-start gap-3">
                {danger && (
                  <div className="w-9 h-9 rounded-xl bg-red-50 border border-red-100 flex items-center justify-center shrink-0 mt-0.5">
                    <AlertTriangle size={16} className="text-red-500" />
                  </div>
                )}
                <div>
                  <h3 className="text-sm font-bold text-ink-900">{title}</h3>
                  <p className="text-xs text-ink-500 mt-1 leading-relaxed">{message}</p>
                </div>
              </div>
              <button
                onClick={onCancel}
                className="p-1 rounded-lg text-ink-300 hover:text-ink-600 hover:bg-ink-50 transition-colors shrink-0 ml-2"
              >
                <X size={14} />
              </button>
            </div>

            {/* Actions */}
            <div className="flex items-center gap-2 px-5 pb-5 justify-end">
              <button
                onClick={onCancel}
                className="px-4 py-2 text-xs font-semibold text-ink-600 bg-ink-50 hover:bg-ink-100 rounded-xl border border-ink-100 transition-colors"
              >
                {cancelLabel}
              </button>
              <button
                ref={confirmRef}
                onClick={onConfirm}
                className={`px-4 py-2 text-xs font-semibold text-white rounded-xl transition-colors ${
                  danger
                    ? 'bg-red-500 hover:bg-red-600 border border-red-600'
                    : 'bg-amber-500 hover:bg-amber-600 border border-amber-600'
                }`}
              >
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
