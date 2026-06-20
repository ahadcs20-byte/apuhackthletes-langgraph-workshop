import { useState, useCallback, useRef, useEffect } from 'react'
import {
  ReactFlow,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  Panel,
  type Node,
  type Edge,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { getMindmap } from '../services/api'
import { Maximize2, Minimize2, Loader2, RefreshCw } from 'lucide-react'

interface Props {
  sessionId: string
  isFullscreen?: boolean
  onToggleFullscreen?: () => void
}

const RADIUS_NORMAL = 120
const RADIUS_FULL = 260

function layoutNodes(rawNodes: { id: string; label: string }[], fullscreen: boolean): Node[] {
  const radius = fullscreen ? RADIUS_FULL : RADIUS_NORMAL
  const cx = fullscreen ? 300 : 130
  const cy = fullscreen ? 300 : 130
  return rawNodes.map((n, i) => {
    const angle = rawNodes.length === 1 ? 0 : (i / rawNodes.length) * 2 * Math.PI
    return {
      id: n.id,
      position: {
        x: rawNodes.length === 1 ? cx : cx + Math.cos(angle) * radius,
        y: rawNodes.length === 1 ? cy : cy + Math.sin(angle) * radius,
      },
      data: { label: n.label },
      style: {
        background: '#fff',
        border: '1px solid #FACC15',
        borderRadius: '8px',
        fontSize: fullscreen ? '13px' : '10px',
        padding: '6px 10px',
        color: '#451A03',
        fontFamily: 'Syne, sans-serif',
        boxShadow: '0 2px 6px rgba(0,0,0,0.07)',
        fontWeight: 600,
        maxWidth: fullscreen ? 180 : 100,
        whiteSpace: 'normal' as const,
        wordBreak: 'break-word' as const,
      },
    }
  })
}

export default function MindMap({ sessionId, isFullscreen, onToggleFullscreen }: Props) {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  // Store raw data separately so re-layout on fullscreen toggle doesn't need a network call
  const rawDataRef = useRef<{ nodes: { id: string; label: string }[]; edges: { source: string; target: string }[] } | null>(null)

  const applyLayout = useCallback((fullscreen: boolean) => {
    if (!rawDataRef.current) return
    const { nodes: rawNodes, edges: rawEdges } = rawDataRef.current
    setNodes(layoutNodes(rawNodes, fullscreen))
    setEdges(rawEdges.map((e, i) => ({
      id: `e${i}-${e.source}-${e.target}`,
      source: e.source,
      target: e.target,
      animated: true,
      style: { stroke: '#C9A84C', strokeWidth: 1.5 },
    })))
  }, [setNodes, setEdges])

  const fetchGraph = useCallback(async (refresh = false) => {
    setLoading(true)
    setError('')
    try {
      const data = await getMindmap(sessionId, refresh)
      rawDataRef.current = data
      applyLayout(!!isFullscreen)
    } catch {
      setError('Failed to generate mind map.')
    } finally {
      setLoading(false)
    }
  }, [sessionId, applyLayout, isFullscreen])

  // Only fetch on mount / sessionId change — NOT on fullscreen toggle
  const hasFetchedRef = useRef(false)
  useEffect(() => {
    if (!hasFetchedRef.current) {
      hasFetchedRef.current = true
      fetchGraph()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId])

  // Re-layout when fullscreen changes without fetching again
  useEffect(() => {
    if (rawDataRef.current) {
      applyLayout(!!isFullscreen)
    }
  }, [isFullscreen, applyLayout])

  return (
    <div className={`relative ${isFullscreen ? 'w-full h-full bg-canvas' : 'w-full h-64 border border-ink-100 rounded-xl bg-white overflow-hidden shadow-sm'}`}>
      {loading && (
        <div className="absolute inset-0 z-10 bg-white/60 backdrop-blur-sm flex items-center justify-center">
          <Loader2 className="animate-spin text-amber-500" size={22} />
        </div>
      )}

      {error && !loading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center p-4 text-center text-xs text-red-500">
          {error}
        </div>
      )}

      {!loading && !error && nodes.length === 0 && (
        <div className="absolute inset-0 z-10 flex items-center justify-center p-4 text-center text-[10px] text-ink-400 leading-relaxed">
          Not enough context to generate a map yet.<br />Add memories or start an assignment run!
        </div>
      )}

      <ReactFlow
        style={{ width: '100%', height: '100%' }}
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        fitView
        fitViewOptions={{ padding: 0.3 }}
        minZoom={0.3}
      >
        <Background color="#DDE1E9" gap={16} />
        {isFullscreen && <Controls />}

        <Panel position="top-right" className="flex gap-1.5 m-2">
          <button
            onClick={() => fetchGraph(true)}
            className="p-1.5 bg-white border border-ink-100 rounded-lg shadow-sm text-ink-500 hover:text-amber-600 transition-colors"
            title="Refresh Map"
          >
            <RefreshCw size={13} />
          </button>
          {onToggleFullscreen && (
            <button
              onClick={onToggleFullscreen}
              className="p-1.5 bg-white border border-ink-100 rounded-lg shadow-sm text-ink-500 hover:text-amber-600 transition-colors"
              title={isFullscreen ? 'Minimize' : 'Fullscreen'}
            >
              {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
          )}
        </Panel>
      </ReactFlow>
    </div>
  )
}
