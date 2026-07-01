import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Check, FileText, Paperclip, Send, Sparkles, X, UploadCloud,
  Trash2, Network, GitBranch, BrainCircuit,
  Plus, ChevronRight, PanelRightClose, PanelRightOpen,
} from 'lucide-react'
import MessageBubble, { type Message, TypingIndicator } from './MessageBubble'
import ExportPanel from './ExportPanel'
import MindMap from './MindMap'
import ConfirmModal from './ConfirmModal'
import FilePreviewModal from './FilePreviewModal'
import { ReactFlowProvider } from '@xyflow/react'
import {
  streamChat,
  type ChatSummary,
  type SessionInfo,
  type AgentChoice,
  type AgentAction,
  type MemoryInfo,
  uploadFiles,
  deleteUpload,
  branchSession,
  addMemory,
  deleteMemory,
  type ChatConfig,
  type UploadedResource,
} from '../services/api'

const WELCOME: Message = {
  id: 'welcome',
  role: 'assistant',
  content: "Hi! I'm your AI assignment helper.\n\nAttach your brief, rubric, or any reference files, describe your assignment, and I'll guide you through the process step-by-step.",
  timestamp: new Date(),
}

const STAGES = ['intake', 'research', 'structure', 'draft', 'review', 'export'] as const
const ACCEPTED_UPLOADS = '.pdf,.docx,.csv,.txt'

type StageName = typeof STAGES[number]
type StageStatus = 'pending' | 'active' | 'done'

const STAGE_LABELS: Record<StageName, string> = {
  intake: 'Intake', research: 'Research', structure: 'Structure',
  draft: 'Draft', review: 'Review', export: 'Export',
}

const STAGE_ICONS: Record<StageName, string> = {
  intake: '📋', research: '🔍', structure: '🗂️', draft: '✍️', review: '✅', export: '📦',
}

const SLASH_COMMANDS = [
  { id: 'web-search', label: 'Web Search', icon: '🔍', desc: 'Search the web for info' },
  { id: 'draft', label: 'Draft', icon: '✍️', desc: 'Jump straight to drafting' },
  { id: 'code', label: 'Code', icon: '💻', desc: 'Ask a coding question' },
  { id: 'summarize', label: 'Summarize', icon: '📝', desc: 'Summarize context or files' },
]

interface Props {
  session: SessionInfo
  onSessionUpdated: () => void
  onBranchComplete: (newSessionId: string) => void
  config: ChatConfig
}

function toMessages(session: SessionInfo): Message[] {
  if (session.messages.length === 0) return [WELCOME]
  return session.messages.map(m => ({
    id: String(m.id),
    role: m.role,
    content: m.content,
    timestamp: new Date(m.created_at),
    attachments: m.role === 'user' ? parseAttachedFiles(m.content) : undefined,
  }))
}

function parseAttachedFiles(content: string): string[] | undefined {
  const match = content.match(/(?:^|\n\n)Attached files?:\s*([^\n]+)/i)
  if (!match) return undefined
  return match[1].split(',').map(name => name.trim()).filter(Boolean)
}

function stageStatuses(activeStage: StageName | null, finished: boolean): Record<StageName, StageStatus> {
  const idx = activeStage ? STAGES.indexOf(activeStage) : -1
  return STAGES.reduce((acc, stage, i) => {
    acc[stage] = finished || i < idx ? 'done' : i === idx ? 'active' : 'pending'
    return acc
  }, {} as Record<StageName, StageStatus>)
}

export default function ChatWindow({ session, onSessionUpdated, onBranchComplete, config }: Props) {
  // Prevent useEffect from overwriting locally-added messages that haven't hit the DB yet
  const localOnlyIdsRef = useRef<Set<string>>(new Set())

  const [messages, setMessages] = useState<Message[]>(() => toMessages(session))
  const [input, setInput] = useState('')
  const [pendingFiles, setPendingFiles] = useState<File[]>([])
  const [typing, setTyping] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [activeStage, setActiveStage] = useState<StageName | null>(null)
  const [pipelineDone, setPipelineDone] = useState(false)
  const [error, setError] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [previewFile, setPreviewFile] = useState<UploadedResource | null>(null)
  const [fullMindmap, setFullMindmap] = useState(false)
  const [memories, setMemories] = useState<MemoryInfo[]>(session.memories || [])
  const [newMemory, setNewMemory] = useState('')
  const [isBranching, setIsBranching] = useState(false)
  const [workspaceOpen, setWorkspaceOpen] = useState(true)
  const [workspaceTab, setWorkspaceTab] = useState<'text' | 'map'>('text')

  // Slash commands state
  const [showCommands, setShowCommands] = useState(false)
  const [commandQuery, setCommandQuery] = useState('')
  const [commandIndex, setCommandIndex] = useState(0)

  const filteredCommands = useMemo(() => {
    return SLASH_COMMANDS.filter(cmd => cmd.id.includes(commandQuery) || cmd.label.toLowerCase().includes(commandQuery))
  }, [commandQuery])

  // Confirm modal state
  const [confirmModal, setConfirmModal] = useState<{
    open: boolean; title: string; message: string; danger?: boolean;
    confirmLabel?: string; onConfirm: () => void
  }>({ open: false, title: '', message: '', onConfirm: () => { } })
  const closeModal = () => setConfirmModal(prev => ({ ...prev, open: false }))
  const openConfirm = (opts: Omit<typeof confirmModal, 'open'>) =>
    setConfirmModal({ ...opts, open: true })

  const bottomRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const cleanupRef = useRef<(() => void) | null>(null)
  const streamTimersRef = useRef<Set<number>>(new Set())

  const canExport = session.has_doc || session.has_pptx
  const showPipeline = activeStage !== null || pipelineDone
  const statuses = useMemo(() => stageStatuses(activeStage, pipelineDone), [activeStage, pipelineDone])
  const workspaceVersion = `${session.updated_at}-${session.uploads.length}-${session.memories?.length ?? 0}-${session.outline.length}-${session.review.length}`

  const allFiles = useMemo(() => {
    return [...session.uploads.map(u => u.filename), ...pendingFiles.map(f => f.name)]
  }, [session.uploads, pendingFiles])

  const quickActions = useMemo(() => {
    if (allFiles.length === 0) return []
    const actions = []

    // Check for PDF/TXT
    if (allFiles.some(f => f.toLowerCase().endsWith('.pdf') || f.toLowerCase().endsWith('.txt') || f.toLowerCase().endsWith('.csv'))) {
      actions.push({ label: '📄 Summarize Document', command: '/summarize ' })
    }
    // Check for DOCX/PPTX
    if (allFiles.some(f => f.toLowerCase().endsWith('.docx') || f.toLowerCase().endsWith('.pptx'))) {
      actions.push({ label: '📝 Critique Draft', command: '/draft critique ' })
    }
    // Check for Rubric
    if (allFiles.some(f => f.toLowerCase().includes('rubric') || f.toLowerCase().includes('criteria'))) {
      actions.push({ label: '📋 Extract Rubric', command: '/draft extract rubric ' })
    }

    // Fallback if none match
    if (actions.length === 0) {
      actions.push({ label: '📝 Summarize', command: '/summarize ' })
      actions.push({ label: '🗂️ Extract Outline', command: '/draft extract outline ' })
    }

    return actions
  }, [allFiles])

  // Sync messages from DB, preserving local-only transient messages
  useEffect(() => {
    setMessages(prev => {
      const dbMsgs = toMessages(session)
      const dbIds = new Set(dbMsgs.map(m => m.id))
      // Keep any local-only messages (streaming bubbles, choice cards) that
      // haven't been persisted to DB yet. Once they appear in DB, they'll be
      // replaced by the DB version and removed from localOnlyIds.
      const localOnly = prev.filter(m => localOnlyIdsRef.current.has(m.id) && !dbIds.has(m.id))
      for (const id of [...localOnlyIdsRef.current]) {
        if (dbIds.has(id)) localOnlyIdsRef.current.delete(id)
      }
      return [...dbMsgs, ...localOnly]
    })
    // Always sync memory vault from server
    setMemories(session.memories || [])
  }, [session])

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, typing])
  useEffect(() => () => {
    cleanupRef.current?.()
    streamTimersRef.current.forEach(timer => window.clearInterval(timer))
    streamTimersRef.current.clear()
  }, [])

  // Drag & drop
  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(true) }
  const handleDragLeave = () => setIsDragging(false)
  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault(); setIsDragging(false)
    if (!e.dataTransfer.files?.length) return
    addPendingFiles(e.dataTransfer.files)
  }

  const handleDeleteResource = (path: string) => {
    openConfirm({
      title: 'Remove File',
      message: 'Remove this file from the session context? This cannot be undone.',
      danger: true,
      confirmLabel: 'Remove',
      onConfirm: async () => {
        closeModal()
        try { await deleteUpload(session.session_id, path); await onSessionUpdated() }
        catch (err) { setError(err instanceof Error ? err.message : 'Delete failed') }
      },
    })
  }

  const handleAddMemory = async () => {
    if (!newMemory.trim()) return
    try {
      const mem = await addMemory(session.session_id, newMemory.trim())
      setMemories(prev => [mem, ...prev])
      setNewMemory('')
      await onSessionUpdated()
    } catch {
      setError('Failed to save memory.')
    }
  }

  const handleDeleteMemory = async (id: number) => {
    try {
      await deleteMemory(session.session_id, id)
      setMemories(prev => prev.filter(m => m.id !== id))
      await onSessionUpdated()
    } catch {
      setError('Failed to delete memory.')
    }
  }

  const handleBranch = () => {
    openConfirm({
      title: 'Branch Chat',
      message: `Create a new sub-session branched from "${session.label}"? It will inherit all context, uploads, and memories.`,
      confirmLabel: 'Create Branch',
      onConfirm: async () => {
        closeModal()
        setIsBranching(true)
        try {
          const newSession = await branchSession(session.session_id, `${session.label} (Branch)`)
          await onBranchComplete(newSession.session_id)
        } catch {
          setError('Failed to branch session.')
        } finally {
          setIsBranching(false)
        }
      },
    })
  }

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value
    setInput(val)
    e.target.style.height = 'auto'
    e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`

    const lastSlashIdx = val.lastIndexOf('/')
    if (lastSlashIdx >= 0) {
      const isStart = lastSlashIdx === 0 || val[lastSlashIdx - 1] === ' ' || val[lastSlashIdx - 1] === '\n'
      if (isStart) {
        setShowCommands(true)
        setCommandQuery(val.slice(lastSlashIdx + 1).toLowerCase())
        setCommandIndex(0)
      } else {
        setShowCommands(false)
      }
    } else {
      setShowCommands(false)
    }
  }

  const applyCommand = (cmd: typeof SLASH_COMMANDS[0]) => {
    const lastSlashIdx = input.lastIndexOf('/')
    if (lastSlashIdx >= 0) {
      const before = input.slice(0, lastSlashIdx)
      const newInput = before + `/${cmd.id} `
      setInput(newInput)
    }
    setShowCommands(false)
    textRef.current?.focus()
  }

  const addPendingFiles = (files: FileList | null) => {
    if (!files?.length) return
    setPendingFiles(prev => [...prev, ...Array.from(files)])
  }

  const removePendingFile = (index: number) =>
    setPendingFiles(prev => prev.filter((_, i) => i !== index))

  const handleDone = async (summary: ChatSummary) => {
    setTyping(false)
    if (summary.mode !== 'choice') {
      setPipelineDone(true)
      if (summary.mode !== 'answer') setActiveStage('export')
      // Only sync from DB when the pipeline has actually persisted something.
      // In 'choice' mode the backend is still mid-flight — the DB hasn't changed,
      // so calling onSessionUpdated() would wipe the locally-streamed draft bubble.
      await onSessionUpdated()
    }
  }

  const stopGenerating = () => {
    if (cleanupRef.current) {
      cleanupRef.current()
      setTyping(false)
      setError('Generation paused.')

      // Stop and Steer
      setInput('/draft ')
      textRef.current?.focus()
    }
  }

  // ── Send ─────────────────────────────────────────────────────────────────────
  const sendRaw = (text: string, attachmentNames: string[] = []) => {
    cleanupRef.current?.()
    setError('')

    const textToSend = (attachmentNames.length > 0 && !text.startsWith('__choice__:'))
      ? `${text}\n\nAttached files: ${attachmentNames.join(', ')}`.trim()
      : text

    if (textToSend && !textToSend.startsWith('__choice__:')) {
      const msgId = crypto.randomUUID()
      localOnlyIdsRef.current.add(msgId)
      setMessages(prev => [...prev, {
        id: msgId,
        role: 'user',
        content: textToSend,
        timestamp: new Date(),
        attachments: attachmentNames.length > 0 ? attachmentNames : undefined,
      }])
    }

    setTyping(true)
    let assistantId = ''
    let queuedText = ''
    let streamTimer: number | null = null
    let pendingSummary: ChatSummary | null = null

    const appendAssistantText = (text: string) => {
      if (!text) return
      if (!assistantId) {
        assistantId = crypto.randomUUID()
        // Track so the session sync effect won't wipe it before it's saved to DB
        localOnlyIdsRef.current.add(assistantId)
        setTyping(false)
        setMessages(prev => [
          ...prev,
          { id: assistantId, role: 'assistant', content: text, timestamp: new Date(), isStreaming: true },
        ])
      } else {
        setMessages(prev =>
          prev.map(m => m.id === assistantId ? { ...m, content: m.content + text } : m)
        )
      }
    }

    const stopVisualStream = () => {
      if (streamTimer !== null) {
        window.clearInterval(streamTimer)
        streamTimersRef.current.delete(streamTimer)
        streamTimer = null
      }
    }

    const finishIfReady = () => {
      if (!queuedText && pendingSummary) {
        // Clear streaming flag on the bubble
        setMessages(prev => prev.map(m =>
          m.id === assistantId ? { ...m, isStreaming: false } : m
        ))
        const summary = pendingSummary
        pendingSummary = null
        handleDone(summary)
      }
    }

    const flushQueuedText = (all = false) => {
      if (!queuedText) {
        stopVisualStream()
        finishIfReady()
        return
      }
      const take = all ? queuedText.length : Math.min(queuedText.length, queuedText.startsWith('\n') ? 1 : 4)
      appendAssistantText(queuedText.slice(0, take))
      queuedText = queuedText.slice(take)
      if (!queuedText) {
        stopVisualStream()
        finishIfReady()
      }
    }

    const queueAssistantText = (text: string) => {
      queuedText += text
      if (streamTimer === null) {
        streamTimer = window.setInterval(() => flushQueuedText(false), 16)
        streamTimersRef.current.add(streamTimer)
      }
    }

    const abortStream = streamChat(
      textToSend,
      session.session_id,
      chunk => queueAssistantText(chunk),
      summary => {
        cleanupRef.current = null
        pendingSummary = summary
        // Flush remaining text, then finish. If queue already empty, finish immediately.
        if (queuedText) {
          flushQueuedText(false)
        } else {
          finishIfReady()
        }
      },
      err => {
        cleanupRef.current = null
        flushQueuedText(true)
        // Clear streaming flag on error so cursor disappears
        if (assistantId) {
          setMessages(prev => prev.map(m =>
            m.id === assistantId ? { ...m, isStreaming: false } : m
          ))
        }
        setTyping(false)
        setError(err instanceof Error ? err.message : 'Chat request failed')
      },
      stage => { if (STAGES.includes(stage as StageName)) setActiveStage(stage as StageName) },
      config,
      (choice: AgentChoice) => {
        // Flush ALL remaining queued text immediately before showing the choice bubble.
        // This guarantees text always appears complete before the choice card.
        stopVisualStream()
        if (queuedText) {
          appendAssistantText(queuedText)
          queuedText = ''
        }
        // Mark the current streaming bubble as done
        if (assistantId) {
          setMessages(prev => prev.map(m =>
            m.id === assistantId ? { ...m, isStreaming: false } : m
          ))
        }
        // Now add the choice bubble
        const choiceId = crypto.randomUUID()
        localOnlyIdsRef.current.add(choiceId)
        setMessages(prev => [...prev, {
          id: choiceId, role: 'choice', content: '', timestamp: new Date(), choice,
        }])
      },
      (action: AgentAction) => {
        if (!assistantId) {
          assistantId = crypto.randomUUID()
          setTyping(false)
          setMessages(prev => [
            ...prev,
            { id: assistantId, role: 'assistant', content: '', timestamp: new Date(), isStreaming: true, actions: [action] },
          ])
        } else {
          setMessages(prev =>
            prev.map(m => {
              if (m.id !== assistantId) return m
              const prevActions = m.actions || []
              const existingIdx = prevActions.findIndex(a => a.id === action.id)
              if (existingIdx >= 0) {
                const newActions = [...prevActions]
                newActions[existingIdx] = action
                return { ...m, actions: newActions }
              }
              return { ...m, actions: [...prevActions, action] }
            })
          )
        }
      },
    )
    cleanupRef.current = () => {
      stopVisualStream()
      abortStream()
    }
  }

  const handleChoiceSelect = (choiceId: string, value: string) => {
    setPipelineDone(false)
    setActiveStage(null)
    sendRaw(`__choice__:${choiceId}:${value}`)
  }

  const sendMessage = async () => {
    const text = input.trim()
    if ((!text && pendingFiles.length === 0) || typing || uploading) return

    const filesToUpload = [...pendingFiles]
    const attachmentNames = filesToUpload.map(f => f.name)
    setPendingFiles([])
    setInput('')
    if (textRef.current) textRef.current.style.height = 'auto'
    setPipelineDone(false)
    setActiveStage(null)

    // Upload files first
    if (filesToUpload.length > 0) {
      setUploading(true)
      try {
        await uploadFiles(filesToUpload, session.session_id, !text)
      } catch (err) {
        setPendingFiles(filesToUpload)
        setError(err instanceof Error ? err.message : 'Upload failed')
        setUploading(false)
        return
      }
      setUploading(false)
    }

    // Files only (no text) — show local bubbles immediately, refresh session in background
    if (!text) {
      const userMsgId = crypto.randomUUID()
      const asstMsgId = crypto.randomUUID()
      localOnlyIdsRef.current.add(userMsgId)
      localOnlyIdsRef.current.add(asstMsgId)
      setMessages(prev => [
        ...prev,
        { id: userMsgId, role: 'user', content: '', timestamp: new Date(), attachments: attachmentNames },
        { id: asstMsgId, role: 'assistant', content: "Files attached! Add your instructions when you're ready.", timestamp: new Date() },
      ])
      await onSessionUpdated()
      return
    }
    // With text — refresh session after upload to update uploads list in sidebar
    if (filesToUpload.length > 0) await onSessionUpdated()

    sendRaw(text, attachmentNames)
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (showCommands && filteredCommands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setCommandIndex((i) => (i + 1) % filteredCommands.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setCommandIndex((i) => (i - 1 + filteredCommands.length) % filteredCommands.length)
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        applyCommand(filteredCommands[commandIndex])
        return
      }
      if (e.key === 'Escape') {
        setShowCommands(false)
        return
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage() }
  }

  return (
    <div
      className="flex flex-1 overflow-hidden bg-canvas relative"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {isDragging && (
        <div className="absolute inset-0 bg-amber-500/10 backdrop-blur-[2px] border-2 border-dashed border-amber-400 z-50 flex flex-col items-center justify-center pointer-events-none">
          <UploadCloud size={48} className="text-amber-500 animate-bounce mb-2" />
          <p className="text-sm font-semibold text-amber-700">Drop files here to upload</p>
          <p className="text-xs text-amber-500">PDF, DOCX, CSV, TXT supported</p>
        </div>
      )}

      {/* Confirm modal */}
      <ConfirmModal
        open={confirmModal.open}
        title={confirmModal.title}
        message={confirmModal.message}
        danger={confirmModal.danger}
        confirmLabel={confirmModal.confirmLabel}
        onConfirm={confirmModal.onConfirm}
        onCancel={closeModal}
      />

      {/* File Preview modal */}
      <FilePreviewModal
        file={previewFile}
        sessionId={session.session_id}
        onClose={() => setPreviewFile(null)}
      />

      {/* Fullscreen MindMap */}
      {fullMindmap && (
        <div className="fixed inset-0 z-[100] bg-canvas flex flex-col">
          <header className="flex items-center justify-between px-6 py-4 bg-white border-b border-ink-100 shadow-sm shrink-0">
            <div className="flex items-center gap-2">
              <Network className="text-amber-500" size={18} />
              <h2 className="font-semibold text-ink-900">Knowledge Graph</h2>
            </div>
            <button onClick={() => setFullMindmap(false)} className="btn-ghost">Close Fullscreen</button>
          </header>
          <div className="flex-1">
            <ReactFlowProvider>
              <MindMap
                key={`full-${session.session_id}-${workspaceVersion}`}
                sessionId={session.session_id}
                isFullscreen
                onToggleFullscreen={() => setFullMindmap(false)}
              />
            </ReactFlowProvider>
          </div>
        </div>
      )}

      {/* Main chat column */}
      <div className="flex flex-1 flex-col overflow-hidden border-r border-ink-100 bg-canvas">
        {/* Header */}
        <header className="flex items-center justify-between px-6 py-3.5 border-b border-ink-100 bg-white shrink-0 shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
            <h1 className="font-semibold text-sm text-ink-900 truncate">{session.label}</h1>
            {session.parent_session_id && (
              <span className="badge-amber text-[10px] shrink-0 flex items-center gap-1">
                <GitBranch size={9} /> Branched
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={handleBranch} disabled={isBranching || messages.length <= 1}
              className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2 py-1 rounded-lg transition-colors disabled:opacity-50">
              <GitBranch size={11} />
              {isBranching ? 'Branching…' : 'Branch'}
            </button>
            <div className="flex items-center gap-1.5 border-l border-ink-100 pl-2.5">
              <Sparkles size={12} className="text-amber-500" />
              <span className="text-[10px] font-semibold text-ink-400 uppercase tracking-wider">Groq</span>
            </div>
            <button
              onClick={() => setWorkspaceOpen(p => !p)}
              title={workspaceOpen ? 'Collapse workspace' : 'Expand workspace'}
              className="pl-1.5 rounded-lg text-ink-400 hover:text-amber-600 hover:bg-amber-50 transition-colors"
            >
              {workspaceOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
            </button>
          </div>
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6 scrollbar-hide relative">
          {messages.map(m => (
            <MessageBubble key={m.id} message={m} onChoiceSelect={handleChoiceSelect} />
          ))}
          <AnimatePresence>{typing && <TypingIndicator />}</AnimatePresence>

          {/* Stop Generating Button */}
          {typing && (
            <div className="flex justify-center sticky bottom-2 pointer-events-none mt-2">
              <button
                onClick={stopGenerating}
                className="pointer-events-auto flex items-center gap-1.5 px-3 py-1.5 bg-white border border-ink-200 rounded-full shadow-sm text-[11px] font-semibold text-ink-600 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition-colors"
              >
                <div className="w-2 h-2 rounded-[1px] bg-current" />
                Stop generating
              </button>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Pipeline sticky bar above input */}
        <AnimatePresence>
          {showPipeline && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden shrink-0"
            >
              <div className="px-6 pt-2 pb-1 bg-white border-t border-ink-100">
                <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide">
                  {STAGES.map((stage, i) => {
                    const status = statuses[stage]
                    return (
                      <div key={stage} className="flex items-center gap-1 shrink-0">
                        <div className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-[10px] font-semibold transition-all duration-300 ${status === 'done'
                          ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                          : status === 'active'
                            ? 'bg-amber-500 text-white shadow-sm shadow-amber-500/40 scale-105'
                            : 'bg-ink-50 text-ink-400 border border-ink-100'
                          }`}>
                          {status === 'done' ? <Check size={9} strokeWidth={3} /> : <span>{STAGE_ICONS[stage]}</span>}
                          <span>{STAGE_LABELS[stage]}</span>
                          {status === 'active' && (
                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                          )}
                        </div>
                        {i < STAGES.length - 1 && (
                          <ChevronRight size={10} className={`shrink-0 ${statuses[STAGES[i + 1]] !== 'pending' ? 'text-amber-400' : 'text-ink-200'
                            }`} />
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Input bar */}
        <div className="px-6 pb-4 pt-3 border-t border-ink-100 bg-white shrink-0 shadow-lg">
          {/* Quick Action Chips */}
          {quickActions.length > 0 && (
            <div className="flex gap-2 mb-3 overflow-x-auto scrollbar-hide">
              <span className="text-[10px] font-bold text-ink-400 uppercase flex items-center pr-1 shrink-0">Quick Actions</span>
              {quickActions.map(action => (
                <button
                  key={action.label}
                  onClick={() => setInput(action.command)}
                  className="shrink-0 px-2.5 py-1 text-[11px] font-medium bg-white border border-ink-100 rounded-full text-ink-600 hover:text-amber-600 hover:border-amber-200 transition-colors"
                >
                  {action.label}
                </button>
              ))}
            </div>
          )}

          {pendingFiles.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-2">
              {pendingFiles.map((file, i) => (
                <span key={`${file.name}-${i}`} className="inline-flex items-center gap-2 rounded-lg border border-amber-100 bg-amber-50 px-2.5 py-1 text-[11px] text-amber-700 max-w-full">
                  <FileText size={12} className="shrink-0" />
                  <span className="truncate max-w-56">{file.name}</span>
                  <button onClick={() => removePendingFile(i)} className="text-amber-500 hover:text-red-600">
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="relative border border-ink-100 rounded-xl bg-white shadow-sm focus-within:border-amber-400 focus-within:ring-2 focus-within:ring-amber-400/12 transition-all duration-150 flex items-end gap-2 px-3 py-2">
            {/* Command Menu Popup */}
            <AnimatePresence>
              {showCommands && filteredCommands.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                  className="absolute bottom-[calc(100%+8px)] left-0 w-64 bg-white border border-ink-100 rounded-xl shadow-xl overflow-hidden z-50"
                >
                  <div className="p-1.5 space-y-0.5">
                    {filteredCommands.map((cmd, i) => (
                      <button
                        key={cmd.id}
                        onClick={() => applyCommand(cmd)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center gap-2.5 transition-colors ${i === commandIndex ? 'bg-amber-50' : 'hover:bg-ink-50'
                          }`}
                      >
                        <span className="text-sm">{cmd.icon}</span>
                        <div>
                          <div className="text-[12px] font-semibold text-ink-900">/{cmd.id}</div>
                          <div className="text-[10px] text-ink-400">{cmd.desc}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            <label
              id="btn-attach"
              aria-disabled={uploading}
              onClick={e => {
                if (uploading) e.preventDefault()
              }}
              className={`relative p-2 rounded-lg transition-colors shrink-0 mb-0.5 cursor-pointer text-ink-400 hover:text-amber-600 hover:bg-amber-50 overflow-hidden ${uploading ? 'opacity-40 pointer-events-none' : ''
                }`}
              title="Attach files"
            >
              <Paperclip size={15} />
              <input
                ref={fileRef}
                type="file"
                multiple
                accept={ACCEPTED_UPLOADS}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                onChange={e => addPendingFiles(e.target.files)}
                tabIndex={-1}
              />
            </label>
            <textarea ref={textRef} id="chat-input" rows={1} value={input} onChange={handleInput} onKeyDown={onKey}
              placeholder={pendingFiles.length > 0 ? 'Add instructions for the attached file...' : 'Describe your assignment or ask a question...'}
              className="flex-1 resize-none bg-transparent text-sm text-ink-900 placeholder-ink-300 outline-none py-2 leading-relaxed max-h-40 scrollbar-hide" />
            <button id="btn-send" onClick={sendMessage}
              disabled={(!input.trim() && pendingFiles.length === 0) || typing || uploading}
              className="p-2 shrink-0 mb-0.5 rounded-lg flex items-center justify-center text-white bg-amber-500 hover:bg-amber-600 disabled:opacity-40 disabled:pointer-events-none transition-colors"
              title="Send">
              <Send size={14} />
            </button>
          </div>
          {uploading ? (
            <p className="text-[10px] text-amber-600 text-center mt-2.5">Attaching files…</p>
          ) : error ? (
            <p className="text-[10px] text-red-600 text-center mt-2.5">{error}</p>
          ) : (
            <p className="text-[10px] text-ink-400 text-center mt-2.5">Enter to send · Shift+Enter for newline · Drag files to attach</p>
          )}
        </div>
      </div>

      {/* Right workspace panel */}
      <AnimatePresence initial={false}>
        {workspaceOpen && (
          <motion.aside
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 300, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeInOut' }}
            className="shrink-0 bg-white flex flex-col overflow-hidden shadow-sm border-l border-ink-100"
          >
            <div className="overflow-y-auto scrollbar-hide flex-1">

              {/* Workspace header + Map toggle */}
              <div className="px-4 py-3.5 border-b border-ink-100 flex items-center justify-between bg-surface sticky top-0 z-10">
                <div className="flex items-center gap-2">
                  <Network size={14} className="text-amber-500" />
                  <span className="text-xs font-bold uppercase tracking-wider text-ink-900">Workspace</span>
                </div>
                <div className="flex items-center gap-1 bg-ink-50 p-0.5 rounded-lg border border-ink-100">
                  <button onClick={() => setWorkspaceTab('text')} className={`px-2 py-0.5 text-[9px] font-bold uppercase rounded-md transition-all ${workspaceTab === 'text' ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-400 hover:text-ink-600'}`}>Text</button>
                  <button onClick={() => setWorkspaceTab('map')} className={`px-2 py-0.5 text-[9px] font-bold uppercase rounded-md transition-all ${workspaceTab === 'map' ? 'bg-white text-amber-700 shadow-sm' : 'text-ink-400 hover:text-ink-600'}`}>Map</button>
                </div>
              </div>

              <div className="p-4 flex flex-col gap-4">
                {workspaceTab === 'map' ? (
                  <div className="space-y-2">
                    <p className="text-[10px] text-ink-400 font-bold uppercase tracking-wider px-1">Knowledge Graph</p>
                    <ReactFlowProvider>
                      <MindMap
                        key={`panel-${session.session_id}-${workspaceVersion}`}
                        sessionId={session.session_id}
                        onToggleFullscreen={() => setFullMindmap(true)}
                      />
                    </ReactFlowProvider>
                  </div>
                ) : (
                  <>
                    {/* Session Files */}
                    <div>
                      <p className="text-[10px] text-ink-400 font-bold uppercase tracking-wider mb-2 px-1">Session Files</p>
                      {session.uploads.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-ink-200 bg-canvas px-3 py-4 text-center text-xs text-ink-400">
                          Drag & drop or use 📎 to attach files.
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {session.uploads.map(resource => {
                            return (
                              <div key={`${resource.filename}-${resource.path}`} className="rounded-lg border border-ink-100 bg-white px-2.5 py-2 shadow-sm group">
                                <div className="flex items-center justify-between gap-2">
                                  <div
                                    className="flex items-center gap-1.5 text-xs font-medium text-ink-900 min-w-0 flex-1 cursor-pointer"
                                    onClick={() => setPreviewFile(resource)}
                                  >
                                    <FileText size={12} className="text-amber-500 shrink-0" />
                                    <span className="truncate">{resource.filename}</span>
                                  </div>
                                  <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <button onClick={() => handleDeleteResource(resource.path)}
                                      className="p-0.5 hover:bg-ink-100 rounded text-ink-400 hover:text-red-600">
                                      <Trash2 size={11} />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>

                    {/* Outline / review */}
                    {(session.outline || session.review) && (
                      <div className="space-y-3">
                        <div className="divider" />
                        {session.outline && <SideText title="Outline" content={session.outline} />}
                        {session.review && <SideText title="Review" content={session.review} />}
                      </div>
                    )}

                    {/* Export */}
                    {canExport && (
                      <>
                        <div className="divider" />
                        <ExportPanel
                          sessionId={session.session_id}
                          hasDoc={session.has_doc}
                          hasPptx={session.has_pptx}
                        />
                      </>
                    )}
                  </>
                )}

                {/* Memory Vault */}
                <div>
                  <div className="divider mb-3" />
                  <div className="flex items-center justify-between px-1 mb-2">
                    <p className="text-[10px] text-ink-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                      <BrainCircuit size={11} /> Memory Vault
                    </p>
                    <span className="badge-amber">{memories.length}</span>
                  </div>

                  <div className="space-y-1.5 mb-2 max-h-64 overflow-y-auto pr-0.5 scrollbar-hide">
                    {memories.length === 0 ? (
                      <p className="text-[14px] text-ink-400 italic text-center py-2 bg-canvas rounded-lg border border-ink-100">No memories yet.</p>
                    ) : (
                      memories.map(m => (
                        <div key={m.id} className="group relative rounded-lg border border-amber-100 bg-amber-50/50 p-2 text-[12px] text-ink-700 leading-relaxed">
                          <p className="pr-5">{m.content}</p>
                          <button onClick={() => handleDeleteMemory(m.id)} className="absolute top-1 right-1 p-1 text-ink-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity">
                            <Trash2 size={11} />
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="flex gap-1">
                    <input
                      value={newMemory}
                      onChange={e => setNewMemory(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && handleAddMemory()}
                      placeholder="Add a fact or preference..."
                      className="flex-1 text-[12px] px-2 py-1.5 rounded-md border border-ink-200 bg-white placeholder-ink-300 focus:outline-none focus:border-amber-400"
                    />
                    <button onClick={handleAddMemory} disabled={!newMemory.trim()} className="p-1.5 bg-amber-100 text-amber-700 rounded-md hover:bg-amber-200 disabled:opacity-50 transition-colors">
                      <Plus size={13} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  )
}

function SideText({ title, content }: { title: string; content: string }) {
  return (
    <div>
      <p className="text-[10px] text-ink-400 font-bold uppercase tracking-wider mb-1.5 px-1">{title}</p>
      <p className="rounded-lg border border-ink-100 bg-canvas px-3 py-2 text-[10px] leading-relaxed text-ink-600 whitespace-pre-wrap max-h-36 overflow-y-auto">
        {content}
      </p>
    </div>
  )
}
