import { useEffect, useMemo, useState } from 'react'
import { FileText, Loader2, MessageSquare, RefreshCw } from 'lucide-react'
import ChatWindow from '../components/ChatWindow'
import Sidebar, { type WorkspaceView } from '../components/Sidebar'
import {
  API_BASE,
  checkHealth,
  createSession,
  getSession,
  listSessions,
  type SessionInfo,
} from '../services/api'

export default function Home() {
  const [view, setView] = useState<WorkspaceView>('sessions')
  const [sessions, setSessions] = useState<SessionInfo[]>([])
  const [activeSessionId, setActiveSessionId] = useState('')
  const [loading, setLoading] = useState(true)
  const [health, setHealth] = useState('Checking')

  const activeSession = useMemo(
    () => sessions.find(session => session.session_id === activeSessionId) ?? sessions[0],
    [activeSessionId, sessions],
  )

  const refreshActiveSession = async () => {
    if (!activeSessionId) return
    const updated = await getSession(activeSessionId)
    setSessions(prev => {
      const rest = prev.filter(session => session.session_id !== updated.session_id)
      return [updated, ...rest]
    })
  }

  const handleNewSession = async () => {
    const next = await createSession(`Assignment ${sessions.length + 1}`)
    setSessions(prev => [next, ...prev])
    setActiveSessionId(next.session_id)
    setView('sessions')
  }

  const refreshHealth = async () => {
    try {
      const result = await checkHealth()
      setHealth(`${result.status} v${result.version}`)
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

        if (existing.length > 0) {
          setSessions(existing)
          setActiveSessionId(existing[0].session_id)
        } else {
          const first = await createSession('Assignment 1')
          if (!mounted) return
          setSessions([first])
          setActiveSessionId(first.session_id)
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }

    boot()
    checkHealth()
      .then(result => {
        if (mounted) setHealth(`${result.status} v${result.version}`)
      })
      .catch(() => {
        if (mounted) setHealth('Offline')
      })

    return () => {
      mounted = false
    }
  }, [])

  if (loading || !activeSession) {
    return (
      <div className="h-dvh bg-canvas flex items-center justify-center text-ink-500 text-sm">
        <Loader2 size={16} className="animate-spin mr-2" /> Starting workspace
      </div>
    )
  }

  return (
    <div className="flex h-dvh overflow-hidden">
      <Sidebar activeView={view} onViewChange={setView} onNewSession={handleNewSession} />
      <main className="flex-1 flex overflow-hidden">
        {view === 'settings' ? (
          <SettingsView
            activeSession={activeSession}
            health={health}
            onRefreshHealth={refreshHealth}
          />
        ) : (
          <>
            <SessionRail
              sessions={sessions}
              activeSessionId={activeSession.session_id}
              onSelect={sessionId => {
                setActiveSessionId(sessionId)
                setView('sessions')
              }}
              onNewSession={handleNewSession}
            />
            <ChatWindow
              key={activeSession.session_id}
              session={activeSession}
              onSessionUpdated={refreshActiveSession}
            />
          </>
        )}
      </main>
    </div>
  )
}

function SessionRail({
  sessions,
  activeSessionId,
  onSelect,
  onNewSession,
}: {
  sessions: SessionInfo[]
  activeSessionId: string
  onSelect: (sessionId: string) => void
  onNewSession: () => void
}) {
  return (
    <aside className="w-72 shrink-0 border-r border-ink-100 bg-white flex flex-col overflow-hidden">
      <div className="px-4 py-4 border-b border-ink-100">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-ink-900">Assignment Sessions</h2>
            <p className="text-[11px] text-ink-400 mt-0.5">History, uploads, and resources stay with each session.</p>
          </div>
          <button onClick={onNewSession} className="btn-primary px-2.5 py-1.5 text-[11px] shrink-0">
            New
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1 scrollbar-hide">
        {sessions.map(session => (
          <button
            key={session.session_id}
            onClick={() => onSelect(session.session_id)}
            className={`w-full rounded-lg border px-3 py-2.5 text-left transition-colors ${
              activeSessionId === session.session_id
                ? 'border-blue-100 bg-blue-50'
                : 'border-transparent hover:border-ink-100 hover:bg-canvas'
            }`}
          >
            <div className="flex items-start gap-2">
              <MessageSquare size={14} className={activeSessionId === session.session_id ? 'text-blue-600 mt-0.5' : 'text-ink-400 mt-0.5'} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-semibold text-ink-900">{session.label}</p>
                <p className="text-[10px] text-ink-400 mt-0.5">{formatDate(session.updated_at || session.created_at)}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="badge-neutral text-[9px]">
                    {session.messages.length} chats
                  </span>
                  <span className="badge-neutral text-[9px]">
                    {session.uploads.length} files
                  </span>
                  {(session.has_doc || session.has_pptx) && <span className="badge-green text-[9px]">Export</span>}
                </div>
              </div>
            </div>
          </button>
        ))}
      </div>
    </aside>
  )
}

function SettingsView({
  activeSession,
  health,
  onRefreshHealth,
}: {
  activeSession: SessionInfo
  health: string
  onRefreshHealth: () => void
}) {
  return (
    <section className="flex-1 overflow-y-auto bg-canvas p-6">
      <div className="max-w-2xl space-y-5">
        <div>
          <h1 className="text-lg font-semibold text-ink-900">Settings</h1>
          <p className="text-xs text-ink-500 mt-1">Backend connection and workspace status</p>
        </div>
        <div className="bg-white border border-ink-100 rounded-lg shadow-sm divide-y divide-ink-100">
          <SettingRow label="API URL" value={API_BASE} />
          <SettingRow label="Backend Health" value={health} />
          <SettingRow label="Active Session" value={activeSession.session_id} />
          <SettingRow label="Uploads" value={`${activeSession.uploads.length}`} />
        </div>
        <button onClick={onRefreshHealth} className="btn-primary">
          <RefreshCw size={13} /> Check Backend
        </button>
        {activeSession.uploads.length > 0 && (
          <div className="bg-white border border-ink-100 rounded-lg shadow-sm p-4">
            <h2 className="text-sm font-semibold text-ink-900 mb-3">Active Session Files</h2>
            <div className="space-y-2">
              {activeSession.uploads.map(resource => (
                <div key={`${resource.filename}-${resource.path}`} className="flex items-center gap-2 text-xs text-ink-600">
                  <FileText size={13} className="text-blue-600" />
                  <span className="truncate">{resource.filename}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

function SettingRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <span className="text-xs font-medium text-ink-500">{label}</span>
      <span className="text-xs font-mono text-ink-900 text-right break-all">{value}</span>
    </div>
  )
}

function formatDate(value: string) {
  if (!value) return 'Just now'
  return new Intl.DateTimeFormat([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}
