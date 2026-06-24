/**
 * MessageBubble — renders a single chat message.
 * Supports: user | assistant | choice (interactive decision card)
 */
import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import ReactMarkdown from 'react-markdown'
import { FileText, GraduationCap, Sparkles, User, Loader2, CheckCircle2, AlertCircle, ChevronDown, ChevronUp } from 'lucide-react'
import type { AgentChoice, AgentAction } from '../services/api'

export interface Message {
  id: string
  role: 'user' | 'assistant' | 'choice'
  content: string
  timestamp: Date
  attachments?: string[]        // file names attached to this user message
  choice?: AgentChoice          // for role='choice' bubbles
  choiceSelected?: string       // value the user picked
  actions?: AgentAction[]       // internal agent actions to display
  isStreaming?: boolean          // true while this assistant message is still receiving chunks
}

interface Props {
  message: Message
  onChoiceSelect?: (choiceId: string, value: string) => void
}

export default function MessageBubble({ message, onChoiceSelect }: Props) {
  const [selected, setSelected] = useState(message.choiceSelected ?? '')
  const [actionsExpanded, setActionsExpanded] = useState(false)

  if (message.role === 'choice' && message.choice) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="flex gap-3.5"
      >
        {/* Agent avatar */}
        <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-amber-500 text-white shadow-sm border border-amber-600">
          <Sparkles size={14} />
        </div>

        {/* Choice card */}
        <div className="max-w-[80%] bg-white border border-amber-200 rounded-xl rounded-tl-none shadow-sm overflow-hidden">
          <div className="px-4 pt-3.5 pb-2">
            <p className="text-[13px] font-semibold text-ink-900">{message.choice.question}</p>
          </div>
          <div className="px-3 pb-3.5 flex flex-wrap gap-2">
            {message.choice.options.map(opt => {
              const isChosen = selected === opt.value
              const isDisabled = selected !== '' && !isChosen
              return (
                <button
                  key={opt.value}
                  disabled={isDisabled}
                  onClick={() => {
                    if (selected) return
                    setSelected(opt.value)
                    onChoiceSelect?.(message.choice!.id, opt.value)
                  }}
                  className={`
                    px-3 py-1.5 rounded-lg text-[12px] font-semibold border transition-all duration-150 cursor-pointer select-none
                    ${isChosen
                      ? 'bg-amber-500 border-amber-600 text-white shadow-sm'
                      : isDisabled
                        ? 'bg-ink-50 border-ink-100 text-ink-300 cursor-not-allowed'
                        : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100 hover:border-amber-300'
                    }
                  `}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
        </div>
      </motion.div>
    )
  }

  const isUser = message.role === 'user'
  const isStreaming = !isUser && !!message.isStreaming

  // Strip the backend-appended "\n\nAttached files: ..." suffix since we render chips separately
  const contentWithoutAttachments = message.content.replace(/(?:^|\n\n)Attached files?:[^\n]*/gi, '').trim()
  const {
    visible: displayContent,
    thoughts: embeddedThoughts,
    isThinking,
  } = isUser ? { visible: contentWithoutAttachments, thoughts: [], isThinking: false } : extractThinkBlocks(contentWithoutAttachments)
  const actions = message.actions || []

  // While streaming think-only content, auto-expand so something is visible
  useEffect(() => {
    if (!isUser && (actions.length > 0 || embeddedThoughts.length > 0 || isThinking) && !displayContent) {
      setActionsExpanded(true)
    }
  }, [actions.length, embeddedThoughts.length, isThinking, displayContent, isUser])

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
          ? 'bg-amber-50 border-amber-200 text-amber-600'
          : 'bg-ink-900 border-ink-800 text-white'
        }`}
      >
        {isUser ? <User size={14} /> : <GraduationCap size={14} />}
      </div>

      {/* Bubble */}
      <div className={`max-w-[75%] group ${isUser ? 'items-end' : 'items-start'} flex flex-col gap-1.5`}>
        {/* File chips (for user messages with attachments) */}
        {isUser && message.attachments && message.attachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5 justify-end">
            {message.attachments.map((name, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-100 border border-amber-200 text-[12px] font-medium text-amber-800"
              >
                <FileText size={10} className="shrink-0" />
                {name}
              </span>
            ))}
          </div>
        )}

        {/* Text content & Actions (for assistant) */}
        {!isUser && (
          <div className="flex flex-col gap-2 w-full">
            {/* Action Log — only shown when there are actions, completed thoughts, or an active think block */}
            {(actions.length > 0 || embeddedThoughts.length > 0 || isThinking) && (
              <div className="bg-white border border-amber-100 rounded-xl shadow-sm overflow-hidden mb-1">
                <button
                  onClick={() => setActionsExpanded(prev => !prev)}
                  className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100/50 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    {isThinking
                      ? <Loader2 size={12} className="animate-spin" />
                      : <Sparkles size={12} />}
                    <span>
                      {isThinking
                        ? 'Thinking…'
                        : `Thought process (${embeddedThoughts.length + actions.length})`}
                    </span>
                  </div>
                  {actionsExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>
                <AnimatePresence initial={false}>
                  {actionsExpanded && (
                    <motion.div
                      initial={{ height: 0 }}
                      animate={{ height: 'auto' }}
                      exit={{ height: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="px-3 py-2 space-y-1.5 border-t border-amber-100">
                        {/* Live thinking indicator — shown while think block is open */}
                        {isThinking && (
                          <div className="flex items-start gap-2 text-[11px] text-amber-600 italic">
                            <Loader2 size={12} className="mt-0.5 animate-spin shrink-0" />
                            <span>Reasoning…</span>
                          </div>
                        )}
                        {/* Completed thought summaries — only shown after </think> is received */}
                        {embeddedThoughts.map((thought, i) => (
                          <div key={`thought-${i}`} className="flex items-start gap-2 text-[11px] text-ink-600">
                            <CheckCircle2 size={12} className="mt-0.5 text-emerald-500 shrink-0" />
                            <span className="whitespace-pre-wrap">{thought}</span>
                          </div>
                        ))}
                        {actions.map(action => (
                          <div key={action.id} className="flex items-start gap-2 text-[11px] text-ink-600">
                            <div className="mt-0.5 shrink-0">
                              {action.status === 'running' && <Loader2 size={12} className="animate-spin text-amber-500" />}
                              {action.status === 'complete' && <CheckCircle2 size={12} className="text-emerald-500" />}
                              {action.status === 'error' && <AlertCircle size={12} className="text-red-500" />}
                            </div>
                            <span className={`whitespace-pre-wrap ${action.status === 'error' ? 'text-red-600' : ''}`}>{action.detail}</span>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {(displayContent || isStreaming) && (
              <div className="px-4 py-3 text-[13px] leading-relaxed shadow-sm bg-white border border-ink-100 text-ink-900 rounded-xl rounded-tl-none">
                {displayContent
                  ? <MarkdownContent content={displayContent} isStreaming={isStreaming} />
                  : isStreaming && (
                    <span className="inline-block w-[2px] h-[1em] bg-amber-500 align-middle animate-blink ml-0.5" aria-hidden />
                  )
                }
              </div>
            )}
          </div>
        )}

        {/* Text content (for user) */}
        {isUser && displayContent && (
          <div className="px-4 py-3 text-[13px] leading-relaxed whitespace-pre-wrap shadow-sm bg-amber-500 border border-amber-600 text-white rounded-xl rounded-tr-none">
            {displayContent}
          </div>
        )}

        {/* Timestamp */}
        <span className="text-[10px] text-ink-400 px-1 font-mono">
          {message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </span>
      </div>
    </motion.div>
  )
}

function extractThinkBlocks(content: string): { visible: string; thoughts: string[]; isThinking: boolean } {
  const thoughts: string[] = []

  // Step 1: Extract only COMPLETE <think>...</think> blocks (must have closing </think>)
  const afterComplete = content.replace(
    /<think>([\s\S]*?)<\/think>/gi,
    (_match, thought: string) => {
      if (thought.trim()) thoughts.push(thought.trim())
      return ''
    }
  )

  // Step 2: Detect an unclosed <think> block still being streamed
  const hasOpenThink = /<think>/i.test(afterComplete)

  // Step 3: Strip the unclosed block from visible content (don't add to thoughts yet)
  const visible = afterComplete.replace(/<think>[\s\S]*$/gi, '').trim()

  return { visible, thoughts, isThinking: hasOpenThink }
}

function MarkdownContent({ content, isStreaming }: { content: string; isStreaming?: boolean }) {
  return (
    <>
      <ReactMarkdown
        components={{
          h1: ({ children }) => <h1 className="text-base font-bold text-ink-950 mt-1 mb-2">{children}</h1>,
          h2: ({ children }) => <h2 className="text-sm font-bold text-ink-950 mt-3 mb-1.5">{children}</h2>,
          h3: ({ children }) => <h3 className="text-[13px] font-bold text-ink-900 mt-2.5 mb-1">{children}</h3>,
          p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
          ul: ({ children }) => <ul className="list-disc pl-5 mb-2 space-y-1">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-5 mb-2 space-y-1">{children}</ol>,
          li: ({ children }) => <li className="pl-0.5">{children}</li>,
          strong: ({ children }) => <strong className="font-semibold text-ink-950">{children}</strong>,
          em: ({ children }) => <em className="italic">{children}</em>,
          a: ({ children, href }) => (
            <a className="font-medium text-amber-700 underline underline-offset-2" href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
          code: ({ children }) => <code className="rounded bg-ink-50 px-1 py-0.5 font-mono text-[12px] text-ink-800">{children}</code>,
          pre: ({ children }) => <pre className="mb-2 overflow-x-auto rounded-lg bg-ink-50 p-3 text-[12px]">{children}</pre>,
        }}
      >
        {content}
      </ReactMarkdown>
      {isStreaming && (
        <span className="inline-block w-[2px] h-[1em] bg-amber-500 align-middle animate-[blink_1s_step-end_infinite] ml-0.5" aria-hidden />
      )}
    </>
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
      <div className="bg-white border border-ink-100 px-4 py-3.5 rounded-xl rounded-tl-none flex items-center gap-1.5 h-10 shadow-sm">
        <span className="typing-dot" />
        <span className="typing-dot" />
        <span className="typing-dot" />
      </div>
    </motion.div>
  )
}
