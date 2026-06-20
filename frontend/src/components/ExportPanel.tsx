/**
 * ExportPanel — download generated .docx / .pptx
 * Styled for an enterprise admin interface.
 */
import { FileText, Presentation, Download, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { exportFile } from '../services/api'

interface ExportAction {
  key:   'docx' | 'pptx'
  label: string
  icon:  typeof FileText
  color: string
}

const EXPORTS: ExportAction[] = [
  { key: 'docx', label: 'Word Document', icon: FileText,     color: 'text-blue-600' },
  { key: 'pptx', label: 'Slide Deck',    icon: Presentation, color: 'text-orange-600' },
]

interface Props {
  sessionId?: string
  disabled?: boolean
  hasDoc: boolean
  hasPptx: boolean
}

export default function ExportPanel({ sessionId, disabled = false, hasDoc, hasPptx }: Props) {
  const [loading, setLoading] = useState<'docx' | 'pptx' | null>(null)
  const [error, setError] = useState('')

  const handleExport = async (key: 'docx' | 'pptx') => {
    if (!sessionId || disabled) return
    setLoading(key)
    setError('')
    try {
      await exportFile(sessionId, key)
    } catch (err) {
      setError(err instanceof Error ? err.message : `No ${key.toUpperCase()} is ready yet`)
    } finally {
      setLoading(null)
    }
  }

  const activeExports = EXPORTS.filter(e => {
    if (e.key === 'docx') return hasDoc
    if (e.key === 'pptx') return hasPptx
    return false
  })

  if (activeExports.length === 0) return null

  return (
    <div className="space-y-2.5">
      <p className="text-[10px] text-ink-400 font-bold uppercase tracking-wider px-1">
        Export Deliverables
      </p>
      <div className="space-y-2">
        {activeExports.map(({ key, label, icon: Icon, color }) => (
          <button
            key={key}
            onClick={() => handleExport(key)}
            disabled={disabled || loading !== null}
            className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg border border-ink-100 bg-white
                       text-ink-700 hover:text-ink-900 hover:bg-canvas hover:border-ink-200
                       transition-all duration-150 shadow-sm text-xs font-medium
                       disabled:opacity-40 disabled:pointer-events-none select-none cursor-pointer"
          >
            {loading === key
              ? <Loader2 size={14} className="animate-spin text-ink-400 shrink-0" />
              : <Icon size={14} className={`${color} shrink-0`} />
            }
            <span className="flex-1 text-left">{label}</span>
            <Download size={13} className="text-ink-400 hover:text-ink-600 transition-colors shrink-0" />
          </button>
        ))}
      </div>
      {error && <p className="text-[11px] text-red-600 px-1">{error}</p>}
    </div>
  )
}
