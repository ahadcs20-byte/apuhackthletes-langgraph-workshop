import axios from 'axios'

export const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

export const GROQ_API_MODEL = import.meta.env.VITE_GROQ_API_MODEL ?? 'qwen/qwen3-32b'

export const api = axios.create({
  baseURL: `${API_BASE}/api`,
  timeout: 120_000,
})

export interface ChatSummary {
  has_doc: boolean
  has_pptx: boolean
  outline: string
  review: string
  mode?: 'answer' | 'pipeline' | 'choice' | 'error'
}

export interface ChoiceOption {
  value: string
  label: string
}

export interface AgentChoice {
  id: string
  question: string
  options: ChoiceOption[]
}

export interface AgentAction {
  id: string
  name: string
  status: 'running' | 'complete' | 'error'
  detail: string
}

export interface ChatConfig {
  model?: string
  memory_limit?: number
  memory_truncate?: number
  search_limit?: number
  search_enabled?: boolean
}

export function streamChat(
  message: string,
  sessionId: string,
  onChunk: (text: string) => void,
  onDone: (summary: ChatSummary) => void,
  onError: (err: unknown) => void,
  onStage?: (stage: string) => void,
  config?: ChatConfig,
  onChoice?: (choice: AgentChoice) => void,
  onAction?: (action: AgentAction) => void,
): () => void {
  const controller = new AbortController()

  fetch(`${API_BASE}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      session_id: sessionId,
      ...config,
    }),
    signal: controller.signal,
  })
    .then(async res => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      if (!res.body) throw new Error('No response body')

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      const handleEvent = (event: string) => {
        const lines = event.split('\n')
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const payload = line.slice(6).replace(/\r$/, '')

          if (payload.startsWith('[STAGE:')) {
            onStage?.(payload.slice(7, -1))
          } else if (payload.startsWith('[CHOICE]')) {
            try {
              const choiceJson = payload.slice('[CHOICE]'.length).trim()
              const choice = JSON.parse(choiceJson) as AgentChoice
              onChoice?.(choice)
            } catch { /* ignore parse errors */ }
          } else if (payload.startsWith('[ACTION]')) {
            try {
              const actionJson = payload.slice('[ACTION]'.length).trim()
              const action = JSON.parse(actionJson) as AgentAction
              onAction?.(action)
            } catch { /* ignore parse errors */ }
          } else if (payload.startsWith('[DONE]')) {
            const json = payload.slice(6).trim()
            onDone(JSON.parse(json) as ChatSummary)
          } else {
            try {
              const text = JSON.parse(payload) as string
              onChunk(text)
            } catch {
              // fallback for unencoded text or legacy formatting
              onChunk(payload)
            }
          }
        }
      }

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        const events = buffer.split('\n\n')
        buffer = events.pop() ?? ''

        for (const event of events) handleEvent(event)
      }
      buffer += decoder.decode()
      if (buffer.trim()) handleEvent(buffer)
    })
    .catch(err => {
      if (err instanceof Error && err.name === 'AbortError') return
      onError(err)
    })

  return () => controller.abort()
}

export async function uploadFiles(files: FileList | File[], sessionId: string, recordMessage = false) {
  const form = new FormData()
  Array.from(files).forEach(f => form.append('files', f))
  form.append('session_id', sessionId)
  form.append('record_message', String(recordMessage))
  try {
    const { data } = await api.post('/upload', form)
    return data as { filenames: string[]; summary: string }
  } catch (err) {
    if (axios.isAxiosError(err)) {
      const detail = err.response?.data?.detail
      throw new Error(typeof detail === 'string' ? detail : err.message, { cause: err })
    }
    throw err
  }
}

export async function exportFile(sessionId: string, format: 'docx' | 'pptx') {
  const res = await api.get(`/export/${sessionId}/${format}`, {
    responseType: 'blob',
  })
  const url = URL.createObjectURL(res.data)
  const link = document.createElement('a')
  link.href = url
  link.download = `hackathlete_output.${format}`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export interface UploadedResource {
  filename: string
  path: string
  text: string
  summary: string
  created_at: string
}

export interface MemoryInfo {
  id: number
  content: string
  created_at: string
  updated_at: string
}

export interface SessionInfo {
  session_id: string
  label: string
  created_at: string
  updated_at: string
  has_doc: boolean
  has_pptx: boolean
  parent_session_id?: string | null
  uploads: UploadedResource[]
  messages: StoredMessage[]
  memories: MemoryInfo[]
  outline: string
  review: string
}

export interface StoredMessage {
  id: number
  role: 'user' | 'assistant'
  content: string
  created_at: string
}

export async function createSession(label: string): Promise<SessionInfo> {
  const { data } = await api.post(`/sessions?label=${encodeURIComponent(label)}`)
  return data
}

export async function branchSession(sessionId: string, label: string): Promise<SessionInfo> {
  const { data } = await api.post(`/sessions/${sessionId}/branch?label=${encodeURIComponent(label)}`)
  return data
}

export async function renameSession(sessionId: string, label: string): Promise<SessionInfo> {
  const { data } = await api.patch(`/sessions/${sessionId}?label=${encodeURIComponent(label)}`)
  return data
}

export async function deleteSession(sessionId: string): Promise<void> {
  await api.delete(`/sessions/${sessionId}`)
}

export async function deleteUpload(sessionId: string, path: string): Promise<void> {
  await api.delete(`/upload?session_id=${encodeURIComponent(sessionId)}&path=${encodeURIComponent(path)}`)
}

export function uploadPreviewUrl(sessionId: string, path: string): string {
  return `${API_BASE}/api/upload/file?session_id=${encodeURIComponent(sessionId)}&path=${encodeURIComponent(path)}`
}

export async function listSessions(): Promise<SessionInfo[]> {
  const { data } = await api.get('/sessions')
  return data
}

export async function getSession(sessionId: string): Promise<SessionInfo> {
  const { data } = await api.get(`/sessions/${sessionId}`)
  return data
}

export async function addMemory(sessionId: string, content: string): Promise<MemoryInfo> {
  const { data } = await api.post(`/sessions/${sessionId}/memories`, { content })
  return data
}

export async function deleteMemory(sessionId: string, memoryId: number): Promise<void> {
  await api.delete(`/sessions/${sessionId}/memories/${memoryId}`)
}

export interface MindMapData {
  nodes: { id: string; label: string }[]
  edges: { source: string; target: string }[]
}

export async function getMindmap(sessionId: string, refresh = false): Promise<MindMapData> {
  const { data } = await api.get(`/sessions/${sessionId}/mindmap`, {
    params: refresh ? { refresh: true } : undefined,
  })
  return data
}

export async function checkHealth(): Promise<{ status: string; version: string }> {
  const { data } = await axios.get(`${API_BASE}/health`)
  return data
}
