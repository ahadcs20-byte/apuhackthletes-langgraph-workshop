import { useState, useCallback, useRef, useEffect, memo } from 'react'
import {
  ReactFlow,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  Panel,
  MarkerType,
  Handle,
  Position,
  type Node,
  type Edge,
  type NodeProps,
  BackgroundVariant,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { getMindmap } from '../services/api'
import { Maximize2, Minimize2, Loader2, RefreshCw } from 'lucide-react'

interface Props {
  sessionId: string
  isFullscreen?: boolean
  onToggleFullscreen?: () => void
}

// ── Custom node: hub (center) ────────────────────────────────────────────────
const HubNode = memo(({ data }: NodeProps) => (
  <div
    style={{
      background: 'linear-gradient(135deg, #C9A84C 0%, #F0C060 50%, #C9A84C 100%)',
      border: '2px solid rgba(255,220,100,0.6)',
      borderRadius: '14px',
      padding: '10px 16px',
      color: '#0C0E12',
      fontFamily: 'Syne, sans-serif',
      fontWeight: 800,
      fontSize: '13px',
      boxShadow: '0 0 24px rgba(201,168,76,0.55), 0 0 48px rgba(201,168,76,0.2), 0 4px 12px rgba(0,0,0,0.4)',
      textAlign: 'center',
      maxWidth: '160px',
      letterSpacing: '-0.01em',
      lineHeight: 1.3,
      position: 'relative'
    }}
  >
    {/* Hub only shoots lines out, so it only needs a Source handle */}
    <Handle type="source" position={Position.Bottom} style={{ visibility: 'hidden' }} />
    {data.label as string}
  </div>
))
HubNode.displayName = 'HubNode'

// ── Custom node: primary child ───────────────────────────────────────────────
const PrimaryNode = memo(({ data }: NodeProps) => (
  <div
    style={{
      background: 'rgba(30, 34, 44, 0.92)',
      border: '1.5px solid rgba(201,168,76,0.45)',
      borderRadius: '10px',
      padding: '8px 13px',
      color: '#F5F0E8',
      fontFamily: 'Syne, sans-serif',
      fontWeight: 600,
      fontSize: '11px',
      boxShadow: '0 0 12px rgba(201,168,76,0.2), 0 4px 16px rgba(0,0,0,0.5)',
      textAlign: 'center',
      maxWidth: '140px',
      lineHeight: 1.35,
      position: 'relative'
    }}
  >
    {/* Receives from Hub, shoots out to Secondary */}
    <Handle type="target" position={Position.Top} style={{ visibility: 'hidden' }} />
    <Handle type="source" position={Position.Bottom} style={{ visibility: 'hidden' }} />
    {data.label as string}
  </div>
))
PrimaryNode.displayName = 'PrimaryNode'

// ── Custom node: secondary child ─────────────────────────────────────────────
const SecondaryNode = memo(({ data }: NodeProps) => (
  <div
    style={{
      background: 'rgba(22, 26, 36, 0.85)',
      border: '1px solid rgba(201,168,76,0.2)',
      borderRadius: '8px',
      padding: '6px 11px',
      color: 'rgba(245,240,232,0.75)',
      fontFamily: 'Syne, sans-serif',
      fontWeight: 500,
      fontSize: '10px',
      boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
      textAlign: 'center',
      maxWidth: '120px',
      lineHeight: 1.3,
      position: 'relative'
    }}
  >
    {/* Only receives lines */}
    <Handle type="target" position={Position.Top} style={{ visibility: 'hidden' }} />
    {data.label as string}
  </div>
))
SecondaryNode.displayName = 'SecondaryNode'

const NODE_TYPES = { hub: HubNode, primary: PrimaryNode, secondary: SecondaryNode }

// ── Layout ────────────────────────────────────────────────────────────────────
function layoutNodes(
  rawNodes: { id: string; label: string }[],
  rawEdges: { source: string; target: string }[],
  fullscreen: boolean,
): Node[] {
  const cx = fullscreen ? 500 : 240
  const cy = fullscreen ? 400 : 200
  const r1 = fullscreen ? 220 : 130
  const r2 = fullscreen ? 380 : 220

  if (rawNodes.length === 0) return []
  if (rawNodes.length === 1) {
    return [{ id: rawNodes[0].id, type: 'hub', position: { x: cx, y: cy }, data: { label: rawNodes[0].label } }]
  }

  const outDegree: Record<string, number> = {}
  rawEdges.forEach(e => { outDegree[e.source] = (outDegree[e.source] || 0) + 1 })
  const hubId = rawNodes.reduce((best, n) =>
    (outDegree[n.id] || 0) > (outDegree[best] || 0) ? n.id : best,
    rawNodes[0].id,
  )

  const primaryIds = new Set(rawEdges.filter(e => e.source === hubId).map(e => e.target))
  const secondaryNodes = rawNodes.filter(n => n.id !== hubId && !primaryIds.has(n.id))
  const primaries = rawNodes.filter(n => primaryIds.has(n.id))

  const positions: Node[] = []

  positions.push({
    id: hubId,
    type: 'hub',
    position: { x: cx, y: cy },
    data: { label: rawNodes.find(n => n.id === hubId)?.label ?? '' },
  })

  primaries.forEach((n, i) => {
    const angle = primaries.length === 1 ? 0 : (i / primaries.length) * 2 * Math.PI - Math.PI / 2
    positions.push({
      id: n.id,
      type: 'primary',
      position: { x: cx + Math.cos(angle) * r1, y: cy + Math.sin(angle) * r1 },
      data: { label: n.label },
    })
  })

  secondaryNodes.forEach((n, i) => {
    const angle = secondaryNodes.length === 1 ? Math.PI / 4 : (i / secondaryNodes.length) * 2 * Math.PI + Math.PI / 6
    positions.push({
      id: n.id,
      type: 'secondary',
      position: { x: cx + Math.cos(angle) * r2, y: cy + Math.sin(angle) * r2 },
      data: { label: n.label },
    })
  })

  return positions
}

// ── Edges ────────────────────────────────────────────────────────────────────
function buildEdges(rawEdges: { source: string; target: string }[], hubId: string): Edge[] {
  return rawEdges.map((e, i) => {
    const isFromHub = e.source === hubId
    return {
      id: `e${i}-${e.source}-${e.target}`,
      source: e.source,
      target: e.target,
      animated: isFromHub,
      style: {
        stroke: isFromHub ? '#C9A84C' : 'rgba(201,168,76,0.45)',
        strokeWidth: isFromHub ? 2 : 1.5,
      },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: isFromHub ? '#C9A84C' : 'rgba(201,168,76,0.45)',
        width: 14,
        height: 14,
      },
    }
  })
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function MindMap({ sessionId, isFullscreen, onToggleFullscreen }: Props) {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const rawDataRef = useRef<{ nodes: { id: string; label: string }[]; edges: { source: string; target: string }[] } | null>(null)

  const applyLayout = useCallback((fullscreen: boolean) => {
    if (!rawDataRef.current) return
    const { nodes: rn, edges: re } = rawDataRef.current
    const outDegree: Record<string, number> = {}
    re.forEach(e => { outDegree[e.source] = (outDegree[e.source] || 0) + 1 })
    const hubId = rn.length > 0
      ? rn.reduce((best, n) => (outDegree[n.id] || 0) > (outDegree[best] || 0) ? n.id : best, rn[0].id)
      : ''
    setNodes(layoutNodes(rn, re, fullscreen))
    setEdges(buildEdges(re, hubId))
  }, [setNodes, setEdges])

  const fetchGraph = useCallback(async (refresh = false) => {
    setLoading(true)
    setError('')
    try {
      const data = await getMindmap(sessionId, refresh)
      rawDataRef.current = data
      applyLayout(!!isFullscreen)
    } catch {
      setError('Failed to generate knowledge graph.')
    } finally {
      setLoading(false)
    }
  }, [sessionId, applyLayout, isFullscreen])

  const hasFetchedRef = useRef(false)
  useEffect(() => {
    if (!hasFetchedRef.current) {
      hasFetchedRef.current = true
      fetchGraph()
    }
  }, [sessionId])

  useEffect(() => {
    if (rawDataRef.current) applyLayout(!!isFullscreen)
  }, [isFullscreen, applyLayout])

  return (
    <div
      className={`relative ${isFullscreen ? 'w-full h-full' : 'w-full h-72 rounded-xl shadow-lg'}`}
      style={{ background: isFullscreen ? '#0C0E12' : '#111318' }}
    >
      {!loading && nodes.length > 0 && (
        <>
          <div style={{
            position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: -1,
            borderRadius: 'inherit',
            background: 'radial-gradient(ellipse at 30% 40%, rgba(201,168,76,0.07) 0%, transparent 60%)',
          }} />
          <div style={{
            position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: -1,
            borderRadius: 'inherit',
            background: 'radial-gradient(ellipse at 70% 65%, rgba(201,168,76,0.04) 0%, transparent 50%)',
          }} />
        </>
      )}

      {loading && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2">
          <Loader2 className="animate-spin text-amber-400" size={22} />
          <span className="text-[10px] text-amber-400/60 font-semibold uppercase tracking-wider">Building graph…</span>
        </div>
      )}

      {error && !loading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center p-4 text-center text-[11px] text-red-400">
          {error}
        </div>
      )}

      {!loading && !error && nodes.length === 0 && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 p-4 text-center">
          <div className="text-2xl opacity-40">🕸️</div>
          <p className="text-[10px] text-amber-200/30 leading-relaxed font-medium">
            Not enough context yet.<br />Start an assignment run to populate the graph!
          </p>
        </div>
      )}

      <ReactFlow
        style={{ width: '100%', height: '100%', background: 'transparent' }}
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={NODE_TYPES}
        fitView
        fitViewOptions={{ padding: 0.25 }}
        minZoom={0.2}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          color="rgba(201,168,76,0.12)"
          gap={20}
          size={1}
        />
        {isFullscreen && (
          <Controls
            style={{
              background: 'rgba(20,24,32,0.9)',
              border: '1px solid rgba(201,168,76,0.2)',
              borderRadius: '10px',
              boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
            }}
          />
        )}

        <Panel position="top-right" className="flex gap-1.5 m-2">
          <button
            onClick={() => fetchGraph(true)}
            className="p-1.5 rounded-lg text-amber-400/60 hover:text-amber-400 transition-colors"
            style={{ background: 'rgba(20,24,32,0.85)', border: '1px solid rgba(201,168,76,0.2)', boxShadow: '0 2px 8px rgba(0,0,0,0.3)' }}
            title="Refresh graph"
          >
            <RefreshCw size={12} />
          </button>
          {onToggleFullscreen && (
            <button
              onClick={onToggleFullscreen}
              className="p-1.5 rounded-lg text-amber-400/60 hover:text-amber-400 transition-colors"
              style={{ background: 'rgba(20,24,32,0.85)', border: '1px solid rgba(201,168,76,0.2)', boxShadow: '0 2px 8px rgba(0,0,0,0.3)' }}
              title={isFullscreen ? 'Minimize' : 'Fullscreen'}
            >
              {isFullscreen ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
            </button>
          )}
        </Panel>
      </ReactFlow>
    </div>
  )
}