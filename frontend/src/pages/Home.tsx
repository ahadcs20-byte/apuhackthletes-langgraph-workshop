import { useEffect, useMemo, useState } from 'react'
import { Loader2, MessageSquare, PlusCircle, Brain, Search, Info, RefreshCw } from 'lucide-react'
import ChatWindow from '../components/ChatWindow'
import Sidebar from '../components/Sidebar'
import ConfirmModal from '../components/ConfirmModal'
import {
  API_BASE,
  checkHealth,
  createSession,
  getSession,
  listSessions,
  renameSession,
  deleteSession,
  type SessionInfo,
} from '../services/api'

export default function Home() {
  const [sessions, setSessions] = useState<SessionInfo[]>([])
  const [activeSessionId, setActiveSessionId] = useState('')
  const [showSettings, setShowSettings] = useState(false)
  const [loading, setLoading] = useState(true)
  const [health, setHealth] = useState('Checking')
  const [backendModel, setBackendModel] = useState('')

  // Confirm modal state
  const [confirmModal, setConfirmModal] = useState<{
    open: boolean; title: string; message: string; danger?: boolean;
    confirmLabel?: string; onConfirm: () => void
  }>({ open: false, title: '', message: '', onConfirm: () => { } })
  const closeModal = () => setConfirmModal(prev => ({ ...prev, open: false }))
  const openConfirm = (opts: Omit<typeof confirmModal, 'open'>) =>
    setConfirmModal({ ...opts, open: true })

  const [settings, setSettings] = useState(() => {
    const saved = localStorage.getItem('agentic_settings')
    if (saved) {
      try { return JSON.parse(saved) } catch { /* ignore */ }
    }
    return {
      model: '',
      memory_limit: 8,
      memory_truncate: 2000,
      search_limit: 4,
      search_enabled: true,
    }
  })

  const activeSession = useMemo(
    () => sessions.find(s => s.session_id === activeSessionId),
    [activeSessionId, sessions],
  )

  const refreshAllSessions = async () => {
    const updated = await listSessions()
    setSessions(updated)
    return updated
  }

  const refreshActiveSession = async () => {
    if (!activeSessionId) return
    const updated = await getSession(activeSessionId)
    setSessions(prev => {
      const rest = prev.filter(s => s.session_id !== updated.session_id)
      return [updated, ...rest]
    })
  }

  const handleNewSession = async () => {
    const next = await createSession(`Assignment ${sessions.length + 1}`)
    setSessions(prev => [next, ...prev])
    setActiveSessionId(next.session_id)
    setShowSettings(false)
  }

  const handleRenameSession = async (sessionId: string, newLabel: string) => {
    try {
      await renameSession(sessionId, newLabel)
      setSessions(prev => prev.map(s => s.session_id === sessionId ? { ...s, label: newLabel } : s))
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Rename failed')
    }
  }

  const handleDeleteSession = (sessionId: string) => {
    openConfirm({
      title: 'Delete Session',
      message: 'Delete this session and all its data? This cannot be undone.',
      danger: true,
      confirmLabel: 'Delete',
      onConfirm: async () => {
        closeModal()
        try {
          await deleteSession(sessionId)
          setSessions(prev => {
            const filtered = prev.filter(s => s.session_id !== sessionId)
            if (activeSessionId === sessionId) {
              setActiveSessionId(filtered.length > 0 ? filtered[0].session_id : '')
            }
            return filtered
          })
        } catch (err) {
          alert(err instanceof Error ? err.message : 'Delete failed')
        }
      },
    })
  }

  // Called by ChatWindow when a branch is created — refresh everything + navigate
  const handleBranchComplete = async (newSessionId: string) => {
    const all = await refreshAllSessions()
    const found = all.find(s => s.session_id === newSessionId)
    if (found) {
      setActiveSessionId(newSessionId)
      setShowSettings(false)
    }
  }

  const handleUpdateSettings = (newSettings: typeof settings) => {
    setSettings(newSettings)
    localStorage.setItem('agentic_settings', JSON.stringify(newSettings))
  }

  const refreshHealth = async () => {
    try {
      const result = await checkHealth()
      setHealth(`${result.status} v${result.version}`)
      setBackendModel(result.groq_model || 'qwen/qwen3-32b')
    } catch {
      setHealth('Offline')
    }
  }

  useEffect(() => {
    let mounted = true
    async function boot() {
      try {
        const existing = await listSessions()
        if (!mounted) return
        setSessions(existing)
        if (existing.length > 0) setActiveSessionId(existing[0].session_id)
      } finally {
        if (mounted) setLoading(false)
      }
    }
    boot()
    checkHealth()
      .then(r => {
        if (mounted) {
          setHealth(`${r.status} v${r.version}`)
          setBackendModel(r.groq_model || 'qwen/qwen3-32b')
        }
      })
      .catch(() => { if (mounted) setHealth('Offline') })
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== 'agentic_settings' || !event.newValue) return
      try {
        setSettings(JSON.parse(event.newValue))
      } catch {
        /* ignore malformed settings */
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  if (loading) {
    return (
      <div className="h-dvh bg-canvas flex items-center justify-center text-ink-500 text-sm">
        <Loader2 size={16} className="animate-spin mr-2" /> Starting workspace
      </div>
    )
  }

  return (
    <div className="flex h-dvh overflow-hidden relative">
      <ConfirmModal
        open={confirmModal.open}
        title={confirmModal.title}
        message={confirmModal.message}
        danger={confirmModal.danger}
        confirmLabel={confirmModal.confirmLabel}
        onConfirm={confirmModal.onConfirm}
        onCancel={closeModal}
      />
      <Sidebar
        activeView={showSettings ? 'settings' : 'sessions'}
        onViewChange={v => setShowSettings(v === 'settings')}
        onNewSession={handleNewSession}
        sessions={sessions}
        activeSessionId={activeSession?.session_id ?? ''}
        onSelectSession={id => { setActiveSessionId(id); setShowSettings(false) }}
        onRenameSession={handleRenameSession}
        onDeleteSession={handleDeleteSession}
      />
      <main className="flex-1 flex overflow-hidden">
        {showSettings ? (
          <SettingsView
            health={health}
            backendModel={backendModel}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onRefreshHealth={refreshHealth}
          />
        ) : activeSession ? (
          <ChatWindow
            key={activeSession.session_id}
            session={activeSession}
            onSessionUpdated={refreshActiveSession}
            onBranchComplete={handleBranchComplete}
            config={settings}
          />
        ) : (
          <EmptySessionState onNew={handleNewSession} />
        )}
      </main>
    </div>
  )
}

// ── Empty State ─────────────────────────────────────────────────────────────

function EmptySessionState({ onNew }: { onNew: () => void }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center bg-canvas gap-4">
      <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-100 flex items-center justify-center">
        <MessageSquare size={22} className="text-amber-500" />
      </div>
      <div className="text-center">
        <h2 className="text-sm font-semibold text-ink-900">No sessions yet</h2>
        <p className="text-xs text-ink-400 mt-1">Create a session to start working on an assignment.</p>
      </div>
      <button onClick={onNew} className="btn-primary gap-2 mt-2">
        <PlusCircle size={14} /> New Session
      </button>
    </div>
  )
}

// ── Settings View ────────────────────────────────────────────────────────────

interface AgenticSettings {
  model: string
  memory_limit: number
  memory_truncate: number
  search_limit: number
  search_enabled: boolean
}

function SettingsView({
  health, backendModel, settings, onUpdateSettings, onRefreshHealth,
}: {
  health: string
  backendModel: string
  settings: AgenticSettings
  onUpdateSettings: (s: AgenticSettings) => void
  onRefreshHealth: () => void
}) {
  const modelOptions = [
    { value: '', label: `Backend default (${backendModel || 'loading...'})` },
    { value: 'qwen/qwen3-32b', label: 'Qwen 3 32B' },
    { value: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B (Versatile)' },
    { value: 'mixtral-8x7b-32768', label: 'Mixtral 8x7B (Long Context)' },
    { value: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B (Fast)' },
    { value: 'gemma2-9b-it', label: 'Gemma 2 9B (Google)' },
  ]

  const handleChange = (key: keyof AgenticSettings, value: unknown) => {
    onUpdateSettings({ ...settings, [key]: value })
  }

  return (
    <section className="flex-1 overflow-y-auto bg-canvas p-6 scrollbar-hide">
      <div className="max-w-2xl space-y-6">
        <div>
          <h1 className="text-lg font-semibold text-ink-900">Agentic Settings</h1>
          <p className="text-xs text-ink-500 mt-1">Configure LLM overrides, memory compaction, and web search</p>
        </div>

        {/* Connection */}
        <div className="bg-white border border-ink-100 rounded-xl p-5 shadow-sm space-y-3.5">
          <h2 className="text-xs font-bold text-ink-400 uppercase tracking-wider">Workspace Connection</h2>
          <div className="grid grid-cols-2 gap-4 text-xs">
            <div className="border border-ink-100 rounded-lg p-3 bg-canvas">
              <span className="text-ink-400 font-medium block">API URL</span>
              <span className="text-ink-900 font-mono mt-1 block truncate">{API_BASE}</span>
            </div>
            <div className="border border-ink-100 rounded-lg p-3 bg-canvas flex justify-between items-center">
              <div>
                <span className="text-ink-400 font-medium block">Backend Status</span>
                <span className="text-ink-900 font-mono mt-1 block">{health}</span>
              </div>
              <button onClick={onRefreshHealth} className="p-2 bg-white hover:bg-ink-50 border border-ink-100 rounded-lg text-ink-600 transition-colors">
                <RefreshCw size={13} className="hover:rotate-180 duration-500 transition-transform" />
              </button>
            </div>
          </div>
        </div>

        {/* LLM Config */}
        <div className="bg-white border border-ink-100 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <Brain size={16} className="text-amber-500" />
            <h2 className="text-xs font-bold text-ink-400 uppercase tracking-wider">LLM & Agent Configuration</h2>
          </div>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-ink-700 block">Model Override</label>
              <select
                value={settings.model}
                onChange={e => handleChange('model', e.target.value)}
                className="w-full text-xs bg-white border border-ink-100 rounded-lg p-2.5 text-ink-900 font-medium outline-none focus:border-amber-500"
              >
                {modelOptions.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
            <div className="rounded-lg bg-amber-50/60 border border-amber-100/60 p-3.5 flex gap-2.5">
              <Info size={16} className="text-amber-500 shrink-0 mt-0.5" />
              <div className="text-[11px] text-amber-900 leading-relaxed">
                <strong className="font-semibold block mb-0.5">How memory works:</strong>
                The agent keeps a rolling window of messages. Older messages are pruned and long messages are cropped to save tokens.
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between items-center text-xs">
                <span className="font-semibold text-ink-700">Memory Window</span>
                <span className="font-mono text-amber-600 font-semibold bg-amber-50 px-2 py-0.5 rounded">{settings.memory_limit} messages</span>
              </div>
              <input type="range" min="2" max="20" step="2" value={settings.memory_limit}
                onChange={e => handleChange('memory_limit', parseInt(e.target.value))}
                className="w-full accent-amber-500 h-1.5 bg-ink-100 rounded-lg appearance-none cursor-pointer" />
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between items-center text-xs">
                <span className="font-semibold text-ink-700">Message Truncation</span>
                <span className="font-mono text-amber-600 font-semibold bg-amber-50 px-2 py-0.5 rounded">{settings.memory_truncate} chars</span>
              </div>
              <input type="range" min="300" max="5000" step="100" value={settings.memory_truncate}
                onChange={e => handleChange('memory_truncate', parseInt(e.target.value))}
                className="w-full accent-amber-500 h-1.5 bg-ink-100 rounded-lg appearance-none cursor-pointer" />
            </div>
          </div>
        </div>

        {/* Search */}
        <div className="bg-white border border-ink-100 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <Search size={15} className="text-amber-500" />
            <h2 className="text-xs font-bold text-ink-400 uppercase tracking-wider">Web Search</h2>
          </div>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-ink-700 block">Web Search & Live Citations</span>
                <span className="text-[10px] text-ink-400">Agent may query DuckDuckGo for live references.</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input type="checkbox" checked={settings.search_enabled}
                  onChange={e => handleChange('search_enabled', e.target.checked)} className="sr-only peer" />
                <div className="w-9 h-5 bg-ink-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-ink-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500" />
              </label>
            </div>
            {settings.search_enabled && (
              <div className="space-y-1.5">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-semibold text-ink-700">Max Results</span>
                  <span className="font-mono text-amber-600 font-semibold bg-amber-50 px-2 py-0.5 rounded">{settings.search_limit}</span>
                </div>
                <input type="range" min="1" max="8" step="1" value={settings.search_limit}
                  onChange={e => handleChange('search_limit', parseInt(e.target.value))}
                  className="w-full accent-amber-500 h-1.5 bg-ink-100 rounded-lg appearance-none cursor-pointer" />
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
