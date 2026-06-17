/**
 * MessageBubble — renders a single chat message (user or assistant)
 * Styled for a clean, professional enterprise SaaS back office.
 */
import { motion } from 'framer-motion'
import { GraduationCap, User } from 'lucide-react'

export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: Date
}

interface Props {
  message: Message
}

export default function MessageBubble({ message }: Props) {
  const isUser = message.role === 'user'

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className={`flex gap-3.5 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
    >
      {/* Avatar */}
      <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 shadow-sm border
        ${isUser
          ? 'bg-blue-50 border-blue-100 text-blue-600'
          : 'bg-ink-900 border-ink-800 text-white'
        }`}
      >
        {isUser
          ? <User size={14} />
          : <GraduationCap size={14} />
        }
      </div>

      {/* Bubble Container */}
      <div className={`max-w-[75%] group ${isUser ? 'items-end' : 'items-start'} flex flex-col gap-1.5`}>
        {/* Actual Bubble */}
        <div className={`px-4 py-3 text-[13px] leading-relaxed whitespace-pre-wrap shadow-card
          ${isUser
            ? 'bg-blue-600 border border-blue-700 text-white rounded-xl rounded-tr-none'
            : 'bg-white border border-ink-100 text-ink-900 rounded-xl rounded-tl-none'
          }`}
        >
          {message.content}
        </div>
        
        {/* Timestamp */}
        <span className="text-[10px] text-ink-400 px-1 font-mono">
          {message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </span>
      </div>
    </motion.div>
  )
}

/* Typing indicator (shown while assistant is streaming) */
export function TypingIndicator() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 6 }}
      className="flex gap-3.5"
    >
      <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-ink-900 border border-ink-800 text-white shadow-sm">
        <GraduationCap size={14} />
      </div>
      <div className="bg-white border border-ink-100 px-4 py-3.5 rounded-xl rounded-tl-none flex items-center gap-1.5 h-10 shadow-card">
        <span className="typing-dot" />
        <span className="typing-dot" />
        <span className="typing-dot" />
      </div>
    </motion.div>
  )
}
