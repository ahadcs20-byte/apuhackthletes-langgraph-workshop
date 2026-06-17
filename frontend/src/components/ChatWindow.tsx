import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import { Check, FileText, Paperclip, Send, Sparkles, UploadCloud, X } from 'lucide-react'
import MessageBubble, { type Message, TypingIndicator } from './MessageBubble'
import ExportPanel from './ExportPanel'
import { streamChat, type ChatSummary, type SessionInfo, uploadFiles } from '../services/api'

const WELCOME: Message = {
  id: 'welcome',
  role: 'assistant',
  content: "Hi! I'm your AI assignment helper.\n\nAttach your brief, rubric, or draft, add instructions in the message box, then send when you're ready.",
  timestamp: new Date(),
}

const STAGES = ['intake', 'research', 'structure', 'draft', 'review', 'export'] as const
const ACCEPTED_UPLOADS = '.pdf,.docx,.csv,.txt'

type StageName = typeof STAGES[number]
type StageStatus = 'pending' | 'active' | 'done'

const STAGE_LABELS: Record<StageName, string> = {
  intake: 'Intake',
  research: 'Research',
  structure: 'Structure',
  draft: 'Draft',
  review: 'Review',
  export: 'Export',
}

interface Props {
  session: SessionInfo
  onSessionUpdated: () => void
}

function toMessages(session: SessionInfo): Message[] {
  if (session.messages.length === 0) return [WELCOME]
  return session.messages.map(message => ({
    id: String(message.id),
    role: message.role,
    content: message.content,
    timestamp: new Date(message.created_at),
  }))
}

function stageStatuses(activeStage: StageName | null, finished: boolean): Record<StageName, StageStatus> {
  const activeIndex = activeStage ? STAGES.indexOf(activeStage) : -1
  return STAGES.reduce((acc, stage, index) => {
    acc[stage] = finished || index < activeIndex ? 'done' : index === activeIndex ? 'active' : 'pending'
    return acc
  }, {} as Record<StageName, StageStatus>)
}

export default function ChatWindow({ session, onSessionUpdated }: Props) {
  const [messages, setMessages] = useState<Message[]>(() => toMessages(session))
  const [input, setInput] = useState('')
  const [pendingFiles, setPendingFiles] = useState<File[]>([])
  const [typing, setTyping] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [activeStage, setActiveStage] = useState<StageName | null>(null)
  const [pipelineDone, setPipelineDone] = useState(false)
  const [error, setError] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const cleanupRef = useRef<(() => void) | null>(null)

  const canExport = session.has_doc || session.has_pptx
  const showPipeline = activeStage !== null || pipelineDone
  const statuses = useMemo(() => stageStatuses(activeStage, pipelineDone), [activeStage, pipelineDone])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, typing, pendingFiles])

  useEffect(() => {
    return () => cleanupRef.current?.()
  }, [])

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value)
    e.target.style.height = 'auto'
    e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`
  }

  const addPendingFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return
    setPendingFiles(prev => [...prev, ...Array.from(files)])
    if (fileRef.current) fileRef.current.value = ''
  }

  const removePendingFile = (index: number) => {
    setPendingFiles(prev => prev.filter((_, i) => i !== index))
  }

  const handleDone = async (summary: ChatSummary) => {
    setTyping(false)
    if (summary.mode === 'answer') {
      await onSessionUpdated()
      return
    }
    setPipelineDone(true)
    setActiveStage('export')
    setMessages(prev => [
      ...prev,
      {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: [
          summary.outline ? `Outline:\n${summary.outline}` : '',
          summary.review ? `Review:\n${summary.review}` : '',
          summary.has_doc || summary.has_pptx ? 'Deliverables are ready in the export panel.' : '',
        ].filter(Boolean).join('\n\n') || 'Done.',
        timestamp: new Date(),
      },
    ])
    await onSessionUpdated()
  }

  const sendMessage = async () => {
    const text = input.trim()
    if ((!text && pendingFiles.length === 0) || typing || uploading) return

    cleanupRef.current?.()
    setError('')
    setPipelineDone(false)
    setActiveStage(null)

    const filesToUpload = pendingFiles
    setPendingFiles([])

    if (filesToUpload.length > 0) {
      setUploading(true)
      try {
        await uploadFiles(filesToUpload, session.session_id)
        await onSessionUpdated()
      } catch (err) {
        setPendingFiles(filesToUpload)
        setError(err instanceof Error ? err.message : 'Upload failed')
        setUploading(false)
        return
      }
      setUploading(false)
    }

    if (!text) {
      setMessages(prev => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: 'Files are attached to this session. Add your instructions when you are ready and I will use them.',
          timestamp: new Date(),
        },
      ])
      return
    }

    const attachmentNote = filesToUpload.length > 0
      ? `\n\nAttached files: ${filesToUpload.map(file => file.name).join(', ')}`
      : ''
    const userMsg: Message = {
      id: crypto.randomUUID(),
      role: 'user',
      content: `${text}${attachmentNote}`,
      timestamp: new Date(),
    }
    setMessages(prev => [...prev, userMsg])
    setInput('')
    if (textRef.current) textRef.current.style.height = 'auto'

    setTyping(true)
    let assistantId = ''
    cleanupRef.current = streamChat(
      text,
      session.session_id,
      chunk => {
        setMessages(prev => {
          if (!assistantId) {
            assistantId = crypto.randomUUID()
            return [...prev, {
              id: assistantId,
              role: 'assistant',
              content: chunk,
              timestamp: new Date(),
            }]
          }
          return prev.map(message =>
            message.id === assistantId
              ? { ...message, content: `${message.content}\n${chunk}` }
              : message,
          )
        })
      },
      summary => {
        cleanupRef.current = null
        handleDone(summary)
      },
      err => {
        cleanupRef.current = null
        setTyping(false)
        setError(err instanceof Error ? err.message : 'Chat request failed')
      },
      stage => {
        if (STAGES.includes(stage as StageName)) {
          setActiveStage(stage as StageName)
        }
      },
    )
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  return (
    <div className="flex flex-1 overflow-hidden bg-canvas">
      <div className="flex flex-1 flex-col overflow-hidden border-r border-ink-100 bg-canvas">
        <header className="flex items-center justify-between px-6 py-4 border-b border-ink-100 bg-white shrink-0 shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
            <h1 className="font-semibold text-sm text-ink-900 truncate">{session.label}</h1>
            <span className="badge-green text-[10px] shrink-0">Active</span>
          </div>
          <div className="flex items-center gap-2">
            <Sparkles size={13} className="text-blue-600" />
            <span className="text-2xs font-semibold text-ink-400 uppercase tracking-wider">Powered by Groq</span>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6 scrollbar-hide">
          {messages.map(m => <MessageBubble key={m.id} message={m} />)}
          <AnimatePresence>{typing && <TypingIndicator />}</AnimatePresence>
          <div ref={bottomRef} />
        </div>

        <div className="px-6 pb-4 pt-3 border-t border-ink-100 bg-white shrink-0 shadow-lg">
          {pendingFiles.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-2">
              {pendingFiles.map((file, index) => (
                <span key={`${file.name}-${index}`} className="inline-flex items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 px-2.5 py-1 text-[11px] text-blue-700 max-w-full">
                  <FileText size={12} className="shrink-0" />
                  <span className="truncate max-w-56">{file.name}</span>
                  <button onClick={() => removePendingFile(index)} className="text-blue-500 hover:text-red-600">
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="border border-ink-100 rounded-xl bg-white shadow-sm focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/12 transition-all duration-150 flex items-end gap-2 px-3 py-2">
            <input
              ref={fileRef}
              type="file"
              multiple
              accept={ACCEPTED_UPLOADS}
              className="hidden"
              onChange={e => addPendingFiles(e.target.files)}
            />
            <button
              id="btn-attach"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="p-2 rounded-lg transition-colors shrink-0 mb-0.5 select-none cursor-pointer text-ink-400 hover:text-ink-600 hover:bg-ink-50 disabled:opacity-40 disabled:pointer-events-none"
              title="Attach files"
            >
              <Paperclip size={15} />
            </button>

            <textarea
              ref={textRef}
              id="chat-input"
              rows={1}
              value={input}
              onChange={handleInput}
              onKeyDown={onKey}
              placeholder={pendingFiles.length > 0 ? 'Add instructions for the attached file...' : 'Describe your assignment, paste a rubric, or ask a question...'}
              className="flex-1 resize-none bg-transparent text-sm text-ink-900 placeholder-ink-300 outline-none py-2 leading-relaxed max-h-40 scrollbar-hide"
            />

            <button
              id="btn-send"
              onClick={sendMessage}
              disabled={(!input.trim() && pendingFiles.length === 0) || typing || uploading}
              className="btn-primary p-2 shrink-0 mb-0.5 rounded-lg flex items-center justify-center"
              title="Send"
            >
              <Send size={14} />
            </button>
          </div>
          {uploading ? (
            <p className="text-[10px] text-blue-600 text-center mt-2.5">Attaching files...</p>
          ) : error ? (
            <p className="text-[10px] text-red-600 text-center mt-2.5">{error}</p>
          ) : (
            <p className="text-[10px] text-ink-400 text-center mt-2.5">Attach files first, add instructions, then send</p>
          )}
        </div>
      </div>

      <aside className="w-72 shrink-0 bg-white flex flex-col p-5 gap-5 overflow-y-auto scrollbar-hide shadow-sm">
        {showPipeline && (
          <div>
            <p className="text-[10px] text-ink-400 font-bold uppercase tracking-wider mb-4 px-1">Task Pipeline</p>
            <div className="space-y-1 relative">
              <div className="absolute left-[9px] top-3 bottom-3 w-0.5 bg-ink-100 -z-0" />
              {STAGES.map((stage, i) => (
                <div key={stage} className="flex items-center gap-3.5 py-2 z-10 relative">
                  <div className={`w-5 h-5 rounded-full border flex items-center justify-center text-[9px] font-mono font-bold shrink-0 ${
                    statuses[stage] === 'done'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                      : statuses[stage] === 'active'
                        ? 'bg-blue-600 border-blue-600 text-white shadow-sm shadow-blue-600/20'
                        : 'bg-white border-ink-150 text-ink-400'
                  }`}>
                    {statuses[stage] === 'done' ? <Check size={10} strokeWidth={3} /> : i + 1}
                  </div>
                  <span className={`text-[12px] font-medium transition-colors ${
                    statuses[stage] === 'done'
                      ? 'text-ink-500 line-through decoration-ink-200'
                      : statuses[stage] === 'active'
                        ? 'text-blue-600 font-semibold'
                        : 'text-ink-500'
                  }`}>
                    {STAGE_LABELS[stage]}
                  </span>
                </div>
              ))}
            </div>
            <div className="divider mt-5" />
          </div>
        )}

        <div>
          <p className="text-[10px] text-ink-400 font-bold uppercase tracking-wider mb-3 px-1">Session Resources</p>
          {session.uploads.length === 0 ? (
            <div className="rounded-lg border border-dashed border-ink-200 bg-canvas px-3 py-5 text-center text-xs text-ink-400">
              Attach files to build this assignment context.
            </div>
          ) : (
            <div className="space-y-2">
              {session.uploads.map(resource => (
                <div key={`${resource.filename}-${resource.path}`} className="rounded-lg border border-ink-100 bg-white px-3 py-2 shadow-sm">
                  <div className="flex items-center gap-2 text-xs font-medium text-ink-900">
                    <FileText size={13} className="text-blue-600 shrink-0" />
                    <span className="truncate">{resource.filename}</span>
                  </div>
                  {resource.summary && <p className="line-clamp-3 text-[11px] leading-relaxed text-ink-500 mt-1.5">{resource.summary}</p>}
                </div>
              ))}
            </div>
          )}
        </div>

        {(session.outline || session.review) && (
          <div className="space-y-3">
            <div className="divider" />
            {session.outline && <SideText title="Outline" content={session.outline} />}
            {session.review && <SideText title="Review" content={session.review} />}
          </div>
        )}

        {canExport && (
          <>
            <div className="divider" />
            <ExportPanel sessionId={session.session_id} />
          </>
        )}

        {!showPipeline && session.uploads.length === 0 && (
          <div className="mt-auto rounded-lg border border-ink-100 bg-canvas px-3 py-3 text-xs text-ink-500">
            <UploadCloud size={14} className="mb-2 text-ink-400" />
            Pipeline and exports appear here after you start an agent run.
          </div>
        )}
      </aside>
    </div>
  )
}

function SideText({ title, content }: { title: string; content: string }) {
  return (
    <div>
      <p className="text-[10px] text-ink-400 font-bold uppercase tracking-wider mb-2 px-1">{title}</p>
      <p className="rounded-lg border border-ink-100 bg-canvas px-3 py-2 text-[11px] leading-relaxed text-ink-600 whitespace-pre-wrap max-h-40 overflow-y-auto">
        {content}
      </p>
    </div>
  )
}
