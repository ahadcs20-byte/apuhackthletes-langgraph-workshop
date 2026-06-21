import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  GraduationCap, MessageSquare, Plus, Settings,
  Edit2, Trash2, Check, X, ChevronDown, ChevronUp,
  PanelRightClose,
  PanelLeftClose,
} from 'lucide-react'
import type { SessionInfo } from '../services/api'

export type WorkspaceView = 'sessions' | 'settings'

interface Props {
  activeView: WorkspaceView
  onViewChange: (view: WorkspaceView) => void
  onNewSession: () => void
  sessions: SessionInfo[]
  activeSessionId: string
  onSelectSession: (sessionId: string) => void
  onRenameSession: (sessionId: string, newLabel: string) => void
  onDeleteSession: (sessionId: string) => void
}

function formatDate(value: string) {
  if (!value) return 'Just now'
  return new Intl.DateTimeFormat([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}

export default function Sidebar({
  activeView, onViewChange, onNewSession,
  sessions, activeSessionId, onSelectSession, onRenameSession, onDeleteSession,
}: Props) {
  const [collapsed, setCollapsed] = useState(false)
  const [sessionsOpen, setSessionsOpen] = useState(true)
  const [editingId, setEditingId] = useState('')
  const [editVal, setEditVal] = useState('')

  const startEdit = (e: React.MouseEvent, id: string, label: string) => {
    e.stopPropagation()
    setEditingId(id)
    setEditVal(label)
  }

  const saveEdit = (id: string) => {
    if (editVal.trim()) onRenameSession(id, editVal.trim())
    setEditingId('')
  }

  return (
    <motion.aside
      animate={{ width: collapsed ? 56 : 240 }}
      transition={{ duration: 0.22, ease: 'easeInOut' }}
      className="relative flex flex-col h-full shrink-0 overflow-hidden"
      style={{ background: '#0B1120', borderRight: '1px solid rgba(255,255,255,0.06)' }}
    >
      {/* Brand */}
      <div className='flex justify-between'>
        <div className="flex items-center gap-2.5 px-3 py-4 cursor-pointer" style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }} onClick={() => {
          if (collapsed) setCollapsed(false)
        }}>

          <div className="w-7 h-7 rounded-lg bg-amber-500 flex items-center justify-center shrink-0">
            {collapsed ? <PanelRightClose size={13} /> : <GraduationCap size={14} className="text-white" />}
          </div>
          {!collapsed && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
              <a href="/">
                <p className="text-[13px] font-bold text-white leading-none tracking-tight">Hackthletes</p>
                <p className="text-[10px] text-white/50 mt-0.5 font-mono uppercase tracking-widest">AI Assistant</p>
              </a>
            </motion.div>
          )}

        </div>
        <button
          onClick={() => setCollapsed(p => !p)}
          className="flex items-center justify-center p-2 rounded-lg text-white/30 hover:text-white hover:bg-white/[0.06] transition-colors shrink-0"
          title={collapsed ? 'Expand' : 'Collapse'}
        >
          <PanelLeftClose size={13} />
        </button>
      </div>
      {/* New Session button */}
      <div className="px-2.5 py-3">
        <button
          onClick={onNewSession}
          className={collapsed
            ? 'w-full flex items-center justify-center p-2 rounded-lg text-white/40 hover:text-white hover:bg-white/[0.06] transition-colors'
            : 'w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg text-[12px] font-semibold text-white bg-amber-500/90 hover:bg-amber-500 transition-colors select-none cursor-pointer'}
          title={collapsed ? 'New Session' : undefined}
        >
          <Plus size={collapsed ? 15 : 13} />
          {!collapsed && 'New Session'}
        </button>
      </div>

      {/* Sessions list */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {!collapsed && (
          <button
            onClick={() => setSessionsOpen(p => !p)}
            className="flex items-center justify-between px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-white/60 hover:text-white/90 transition-colors w-full"
          >
            <span className="flex items-center gap-1.5">
              <MessageSquare size={10} />
              Sessions
            </span>
            {sessionsOpen ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
          </button>
        )}

        <AnimatePresence initial={false}>
          {(sessionsOpen || collapsed) && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="overflow-y-auto scrollbar-hide flex-1 px-2 pb-2 space-y-0.5"
            >
              {sessions.length === 0 && !collapsed && (
                <p className="text-center text-[12px] text-white/35 py-4">No sessions yet</p>
              )}
              {sessions.map(session => {
                const isActive = activeSessionId === session.session_id
                const isEditing = editingId === session.session_id
                return (
                  <div
                    key={session.session_id}
                    onClick={() => !isEditing && onSelectSession(session.session_id)}
                    className={`group w-full rounded-lg border px-2 py-2 text-left transition-colors relative cursor-pointer ${isActive
                      ? 'border-amber-500/30 bg-amber-500/10'
                      : 'border-transparent hover:border-white/[0.12] hover:bg-white/[0.08]'
                      }`}
                    title={collapsed ? session.label : undefined}
                  >
                    {collapsed ? (
                      <div className="flex items-center justify-center">
                        <MessageSquare size={14} className={isActive ? 'text-amber-400' : 'text-white/60'} />
                      </div>
                    ) : (
                      <div className="flex items-start gap-2 pr-10">
                        <MessageSquare size={12} className={`mt-0.5 shrink-0 ${isActive ? 'text-amber-400' : 'text-white/60'}`} />
                        <div className="min-w-0 flex-1">
                          {isEditing ? (
                            <div className="flex items-center gap-1 mt-0.5" onClick={e => e.stopPropagation()}>
                              <input
                                type="text"
                                value={editVal}
                                onChange={e => setEditVal(e.target.value)}
                                onBlur={() => saveEdit(session.session_id)}
                                onKeyDown={e => {
                                  if (e.key === 'Enter') saveEdit(session.session_id)
                                  if (e.key === 'Escape') setEditingId('')
                                }}
                                autoFocus
                                className="w-full text-[11px] px-1 py-0.5 border border-amber-400 rounded bg-white/10 text-white outline-none"
                              />
                              <button onClick={() => saveEdit(session.session_id)} className="text-emerald-400 hover:text-emerald-300"><Check size={15} /></button>
                              <button onClick={() => setEditingId('')} className="text-red-400 hover:text-red-300"><X size={15} /></button>
                            </div>
                          ) : (
                            <>
                              <p className={`truncate text-[12px] font-semibold ${isActive ? 'text-white' : 'text-white/60'}`}>{session.label}</p>
                              <p className="text-[11px] text-white/35 mt-0.5">{formatDate(session.updated_at || session.created_at)}</p>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                    {!isEditing && !collapsed && (
                      <div className="absolute right-1.5 top-2 hidden group-hover:flex items-center gap-0.5">
                        <button
                          onClick={e => startEdit(e, session.session_id, session.label)}
                          className="p-1 rounded text-white/20 hover:text-amber-400 hover:bg-white/[0.06] transition-colors"
                          title="Rename"
                        ><Edit2 size={10} /></button>
                        <button
                          onClick={e => { e.stopPropagation(); onDeleteSession(session.session_id) }}
                          className="p-1 rounded text-white/20 hover:text-red-400 hover:bg-white/[0.06] transition-colors"
                          title="Delete"
                        ><Trash2 size={10} /></button>
                      </div>
                    )}
                  </div>
                )
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Footer: Settings icon */}
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.15)' }} className="flex items-center p-2 gap-1">
        <button
          onClick={() => onViewChange(activeView === 'settings' ? 'sessions' : 'settings')}
          title="Settings"
          className={`flex w-full items-center gap-2 px-2 py-2 rounded-lg transition-colors text-[13px] font-medium ${activeView === 'settings'
            ? 'bg-amber-500/20 text-amber-400'
            : 'text-white/30 hover:text-white hover:bg-white/[0.06]'
            }`}
        >
          <Settings size={14} className="shrink-0" />
          {!collapsed && <span>Settings</span>}
        </button>


      </div>
    </motion.aside>
  )
}
