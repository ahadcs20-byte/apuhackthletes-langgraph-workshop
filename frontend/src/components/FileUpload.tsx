import { useCallback, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, FileSpreadsheet, FileText, ImageIcon, Upload, X } from 'lucide-react'
import { uploadFiles } from '../services/api'

const ACCEPTED = '.pdf,.docx,.csv,.txt'

interface UploadedFile {
  id: string
  name: string
  size: number
  type: string
  status: 'uploading' | 'done' | 'error'
}

interface Props {
  sessionId: string
  onUploaded?: () => void
}

function fileIcon(type: string) {
  if (type.includes('csv')) return <FileSpreadsheet size={14} className="text-emerald-600" />
  if (type.includes('image')) return <ImageIcon size={14} className="text-violet-600" />
  return <FileText size={14} className="text-blue-600" />
}

export default function FileUpload({ sessionId, onUploaded }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [files, setFiles] = useState<UploadedFile[]>([])
  const [error, setError] = useState('')

  const addFiles = useCallback(async (incoming: FileList | null) => {
    if (!incoming || incoming.length === 0) return

    const queued: UploadedFile[] = Array.from(incoming).map(f => ({
      id: crypto.randomUUID(),
      name: f.name,
      size: f.size,
      type: f.type,
      status: 'uploading',
    }))

    setError('')
    setFiles(prev => [...prev, ...queued])

    try {
      await uploadFiles(incoming, sessionId)
      setFiles(prev => prev.map(file =>
        queued.some(q => q.id === file.id) ? { ...file, status: 'done' } : file,
      ))
      onUploaded?.()
    } catch (err) {
      setFiles(prev => prev.map(file =>
        queued.some(q => q.id === file.id) ? { ...file, status: 'error' } : file,
      ))
      setError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      if (inputRef.current) inputRef.current.value = ''
    }
  }, [onUploaded, sessionId])

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragging(false)
    addFiles(e.dataTransfer.files)
  }

  const remove = (id: string) => setFiles(prev => prev.filter(f => f.id !== id))

  return (
    <div className="space-y-3">
      <div
        onDragOver={e => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        className={`relative flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed py-5 px-4 cursor-pointer transition-all duration-150 shadow-inner ${
          dragging ? 'border-blue-500 bg-blue-50/50' : 'border-ink-200 bg-white hover:bg-canvas hover:border-ink-300'
        }`}
      >
        <div className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
          dragging ? 'bg-blue-100 text-blue-600' : 'bg-ink-50 text-ink-500'
        }`}>
          <Upload size={16} />
        </div>
        <p className="text-[12px] text-ink-500 text-center leading-normal">
          <span className="text-blue-600 font-semibold">Click to upload</span> or drag &amp; drop<br />
          <span className="text-ink-400 text-[10px]">PDF, DOCX, CSV, Image</span>
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPTED}
          className="hidden"
          onChange={e => addFiles(e.target.files)}
        />
      </div>

      {error && <p className="text-[11px] text-red-600 px-1">{error}</p>}

      <AnimatePresence>
        {files.length > 0 && (
          <div className="space-y-1.5">
            {files.map(f => (
              <motion.div
                key={f.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.15 }}
                className="flex items-center gap-3 border border-ink-100 bg-white px-3 py-2 rounded-lg text-xs shadow-sm"
              >
                {fileIcon(f.type)}
                <span className="flex-1 truncate text-ink-800 font-medium">{f.name}</span>
                <span className="text-ink-400 font-mono shrink-0">{(f.size / 1024).toFixed(0)} KB</span>
                {f.status === 'done' && <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />}
                {f.status === 'uploading' && <span className="text-[10px] text-blue-600 shrink-0">Uploading</span>}
                {f.status === 'error' && (
                  <button onClick={() => remove(f.id)} className="text-red-500 transition-colors shrink-0">
                    <X size={14} />
                  </button>
                )}
              </motion.div>
            ))}
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}
