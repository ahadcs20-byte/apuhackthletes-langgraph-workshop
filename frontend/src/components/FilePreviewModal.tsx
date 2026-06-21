import { motion, AnimatePresence } from 'framer-motion'
import { Download, ExternalLink, FileText, X } from 'lucide-react'
import { uploadPreviewUrl, type UploadedResource } from '../services/api'

interface Props {
  file: UploadedResource | null
  sessionId: string
  onClose: () => void
}

function fileExt(filename: string) {
  const dot = filename.lastIndexOf('.')
  return dot >= 0 ? filename.slice(dot + 1).toLowerCase() : ''
}

function textBlocks(text: string) {
  return text.split(/\n{2,}/).map(block => block.trim()).filter(Boolean)
}

export default function FilePreviewModal({ file, sessionId, onClose }: Props) {
  if (!file) return null

  const ext = fileExt(file.filename)
  const originalUrl = uploadPreviewUrl(sessionId, file.path)
  const isPdf = ext === 'pdf'

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[200] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 md:p-8"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          onClick={e => e.stopPropagation()}
          className="w-full max-w-6xl h-[90vh] bg-white rounded-2xl shadow-xl border border-ink-100 flex flex-col overflow-hidden"
        >
          <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-ink-100 bg-canvas">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center text-amber-600 border border-amber-100 shrink-0">
                <FileText size={20} />
              </div>
              <div className="min-w-0">
                <h2 className="text-[15px] font-bold text-ink-900 leading-tight truncate">
                  {file.filename}
                </h2>
                <p className="text-[12px] text-ink-400 mt-0.5">
                  {file.created_at ? `Uploaded on ${new Date(file.created_at).toLocaleDateString()}` : `${ext.toUpperCase() || 'File'} preview`}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <a href={originalUrl} target="_blank" rel="noreferrer" title="Open original"
                className="p-2 text-ink-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors">
                <ExternalLink size={17} />
              </a>
              <a href={originalUrl} download={file.filename} target='_blank' rel="noreferrer" title="Download original"
                className="p-2 text-ink-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors">
                <Download size={17} />
              </a>
              <button
                onClick={onClose}
                className="p-2 text-ink-400 hover:text-ink-700 hover:bg-ink-100 rounded-full transition-colors"
                title="Close Preview"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-hidden bg-ink-50">
            {isPdf ? (
              <embed
                src={originalUrl}
                type="application/pdf"
                className="w-full h-full"
              />
            ) : (
              <div className="h-full overflow-y-auto px-4 py-6 md:px-10">
                <article className="mx-auto min-h-full max-w-[820px] bg-white px-8 py-10 md:px-14 md:py-12 shadow-sm border border-ink-100 text-ink-900">
                  <header className="mb-8 border-b border-ink-100 pb-4">
                    <p className="text-[10px] uppercase tracking-widest text-ink-400 font-bold">
                      {ext || 'text'} preview
                    </p>
                    <h3 className="mt-2 text-lg font-semibold leading-snug">{file.filename}</h3>
                  </header>
                  {file.text ? (
                    <div className="space-y-4 text-[14px] leading-7">
                      {textBlocks(file.text).map((block, index) => (
                        <p key={index} className="whitespace-pre-wrap">{block}</p>
                      ))}
                    </div>
                  ) : (
                    <p className="text-ink-400 italic">No extracted text available. Open the original file instead.</p>
                  )}
                </article>
              </div>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  )
}
