import { useState } from 'react'
import { motion } from 'framer-motion'
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  GraduationCap,
  MessageSquare,
  Plus,
  Settings,
} from 'lucide-react'

export type WorkspaceView = 'sessions' | 'uploads' | 'resources' | 'settings'

const NAV_SECTIONS: Array<{
  label: string
  items: Array<{ icon: typeof MessageSquare; label: string; view: WorkspaceView }>
}> = [
  {
    label: 'Workspace',
    items: [
      { icon: MessageSquare, label: 'Sessions', view: 'sessions' },
      { icon: FolderOpen, label: 'Uploads', view: 'uploads' },
      { icon: BookOpen, label: 'Resources', view: 'resources' },
    ],
  },
  {
    label: 'System',
    items: [
      { icon: Settings, label: 'Settings', view: 'settings' },
    ],
  },
]

interface Props {
  activeView: WorkspaceView
  onViewChange: (view: WorkspaceView) => void
  onNewSession: () => void
}

export default function Sidebar({ activeView, onViewChange, onNewSession }: Props) {
  const [collapsed, setCollapsed] = useState(false)

  return (
    <motion.aside
      animate={{ width: collapsed ? 56 : 220 }}
      transition={{ duration: 0.2, ease: 'easeInOut' }}
      className="relative flex flex-col h-full shrink-0 overflow-hidden"
      style={{ background: '#0B1120', borderRight: '1px solid rgba(255,255,255,0.06)' }}
    >
      <div className="flex items-center gap-2.5 px-3 py-4" style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
          <GraduationCap size={14} className="text-white" />
        </div>
        {!collapsed && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            <p className="text-[13px] font-bold text-white leading-none tracking-tight">Hackathlete</p>
            <p className="text-[10px] text-white/30 mt-0.5 font-mono uppercase tracking-widest">Back Office</p>
          </motion.div>
        )}
      </div>

      <div className="px-2.5 py-3">
        <button
          onClick={onNewSession}
          className={collapsed
            ? 'w-full flex items-center justify-center p-2 rounded-lg text-white/40 hover:text-white hover:bg-white/[0.06] transition-colors'
            : 'btn-primary w-full justify-center text-[12px] py-1.5'}
          title={collapsed ? 'New Session' : undefined}
        >
          <Plus size={collapsed ? 15 : 13} />
          {!collapsed && 'New Session'}
        </button>
      </div>

      <nav className="flex-1 px-2 pb-4 space-y-5 overflow-y-auto scrollbar-hide">
        {NAV_SECTIONS.map(section => (
          <div key={section.label}>
            {!collapsed && (
              <p className="px-3 mb-1 text-[10px] font-semibold uppercase tracking-widest text-white/20">
                {section.label}
              </p>
            )}
            <div className="space-y-0.5">
              {section.items.map(({ icon: Icon, label, view }) => (
                <button
                  key={view}
                  onClick={() => onViewChange(view)}
                  className={`nav-item ${activeView === view ? 'active' : ''}`}
                  title={collapsed ? label : undefined}
                >
                  <Icon size={15} className="shrink-0" />
                  {!collapsed && <span>{label}</span>}
                </button>
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }} className="p-2">
        <button
          onClick={() => setCollapsed(p => !p)}
          className="w-full flex items-center justify-center p-2 rounded-lg text-white/30 hover:text-white hover:bg-white/[0.06] transition-colors"
        >
          {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          {!collapsed && <span className="text-[11px] ml-2">Collapse</span>}
        </button>
      </div>
    </motion.aside>
  )
}
