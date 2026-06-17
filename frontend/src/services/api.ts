import axios from 'axios'

export const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

export const api = axios.create({
  baseURL: `${API_BASE}/api`,
  timeout: 120_000,
})

export interface ChatSummary {
  has_doc: boolean
  has_pptx: boolean
  outline: string
  review: string
  mode?: 'answer' | 'pipeline'
}

export function streamChat(
  message: string,
  sessionId: string,
  onChunk: (text: string) => void,
  onDone: (summary: ChatSummary) => void,
  onError: (err: unknown) => void,
  onStage?: (stage: string) => void,
): () => void {
  const controller = new AbortController()

  fetch(`${API_BASE}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, session_id: sessionId }),
    signal: controller.signal,
  })
    .then(async res => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      if (!res.body) throw new Error('No response body')

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        const events = buffer.split('\n\n')
        buffer = events.pop() ?? ''

        for (const event of events) {
          const lines = event.split('\n')
          for (const line of lines) {
            if (!line.startsWith('data: ')) continue
            const payload = line.slice(6).trim()

            if (payload.startsWith('[STAGE:')) {
              onStage?.(payload.slice(7, -1))
            } else if (payload.startsWith('[DONE]')) {
              const json = payload.slice(6).trim()
              onDone(JSON.parse(json) as ChatSummary)
            } else if (payload) {
              onChunk(payload)
            }
          }
        }
      }
    })
    .catch(err => {
      if (err instanceof Error && err.name === 'AbortError') return
      onError(err)
    })

  return () => controller.abort()
}

export async function uploadFiles(files: FileList | File[], sessionId: string) {
  const form = new FormData()
  Array.from(files).forEach(f => form.append('files', f))
  form.append('session_id', sessionId)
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
  summary: string
}

export interface SessionInfo {
  session_id: string
  label: string
  created_at: string
  updated_at: string
  has_doc: boolean
  has_pptx: boolean
  uploads: UploadedResource[]
  messages: StoredMessage[]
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

export async function listSessions(): Promise<SessionInfo[]> {
  const { data } = await api.get('/sessions')
  return data
}

export async function getSession(sessionId: string): Promise<SessionInfo> {
  const { data } = await api.get(`/sessions/${sessionId}`)
  return data
}

export async function checkHealth(): Promise<{ status: string; version: string }> {
  const { data } = await axios.get(`${API_BASE}/health`)
  return data
}
