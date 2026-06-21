import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'

export default function LandingPage() {
  const navigate = useNavigate()
  const canvasRef = useRef<HTMLCanvasElement>(null)

  // ── Particle canvas ────────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let raf: number
    const resize = () => {
      canvas.width = canvas.offsetWidth
      canvas.height = canvas.offsetHeight
    }
    resize()
    window.addEventListener('resize', resize)

    const dots: Array<{ x: number; y: number; vx: number; vy: number; r: number }> = Array.from({ length: 60 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      vx: (Math.random() - 0.5) * 0.3,
      vy: (Math.random() - 0.5) * 0.3,
      r: Math.random() * 1.5 + 0.5,
    }))

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      for (const dot of dots) {
        dot.x += dot.vx
        dot.y += dot.vy
        if (dot.x < 0) dot.x = canvas.width
        if (dot.x > canvas.width) dot.x = 0
        if (dot.y < 0) dot.y = canvas.height
        if (dot.y > canvas.height) dot.y = 0

        ctx.beginPath()
        ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(201,168,76,0.35)`
        ctx.fill()
      }

      // Connections
      for (let i = 0; i < dots.length; i++) {
        for (let j = i + 1; j < dots.length; j++) {
          const dx = dots[i].x - dots[j].x
          const dy = dots[i].y - dots[j].y
          const dist = Math.sqrt(dx * dx + dy * dy)
          if (dist < 100) {
            ctx.beginPath()
            ctx.moveTo(dots[i].x, dots[i].y)
            ctx.lineTo(dots[j].x, dots[j].y)
            ctx.strokeStyle = `rgba(201,168,76,${0.12 * (1 - dist / 100)})`
            ctx.lineWidth = 0.6
            ctx.stroke()
          }
        }
      }

      raf = requestAnimationFrame(draw)
    }
    draw()
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
    }
  }, [])

  const features = [
    {
      icon: '✦',
      title: 'Conversational Agent',
      desc: 'The AI thinks with you — it pauses, asks what you need, and adapts its depth and format to your situation.',
    },
    {
      icon: '◈',
      title: 'Live Web Research',
      desc: 'Agents dynamically decide when to search the web and weave citations directly into your assignment.',
    },
    {
      icon: '▣',
      title: 'Export Ready',
      desc: 'One click to export polished Word documents or presentation slides — or both, your choice.',
    },
    {
      icon: '◎',
      title: 'Context-Aware Memory',
      desc: 'Upload your rubric, notes, or reference files. The agent reads them and keeps them in working memory.',
    },
  ]

  return (
    <div className="landing-root">
      {/* Animated particle layer */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={{ zIndex: 0 }}
      />

      {/* Glow orbs */}
      <div className="orb orb-1" />
      <div className="orb orb-2" />

      {/* Grid overlay */}
      <div className="landing-grid" />

      {/* Nav */}
      <nav className="landing-nav">
        <div className="flex items-center gap-3">
          <a href="/" className="flex items-center gap-3">
            <div className="landing-logo-mark">H</div>
            <span className="landing-wordmark">Hackthletes</span>
          </a>
        </div>
        <button onClick={() => navigate('/app')} className="landing-nav-cta">
          Open App →
        </button>
      </nav>

      {/* Hero */}
      <section className="landing-hero">
        <div className="landing-eyebrow">
          <span className="eyebrow-dot" />
          AI-Powered Academic Assistant
        </div>

        <h1 className="landing-headline">
          Your assignments,<br />
          <em>actually finished.</em>
        </h1>

        <p className="landing-subline">
          Hackthletes is a conversational AI agent that thinks alongside you — drafting, researching, refining, and exporting your academic work step by step.
        </p>

        <div className="landing-cta-row">
          <button onClick={() => navigate('/app')} className="landing-cta-primary">
            Start an Assignment
          </button>
          <a
            href="https://github.com/jiayin04/apuhackthletes-langgraph-workshop"
            target="_blank"
            rel="noreferrer"
            className="landing-cta-ghost"
          >
            View on GitHub
          </a>
        </div>

        {/* Marquee strip */}
        <div className="landing-marquee-wrap">
          <div className="landing-marquee-track">
            {['Intake', 'Research', 'Structure', 'Draft', 'Review', 'Export', 'Citations', 'Outline', 'Rubric', 'Web Search'].map((chip, i) => (
              <span key={i} className="landing-marquee-chip">{chip}</span>
            ))}
            {['Intake', 'Research', 'Structure', 'Draft', 'Review', 'Export', 'Citations', 'Outline', 'Rubric', 'Web Search'].map((chip, i) => (
              <span key={`b${i}`} className="landing-marquee-chip">{chip}</span>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="landing-features">
        {features.map((f, i) => (
          <div key={i} className="landing-feature-card" style={{ animationDelay: `${i * 0.1}s` }}>
            <div className="feature-icon">{f.icon}</div>
            <h3 className="feature-title">{f.title}</h3>
            <p className="feature-desc">{f.desc}</p>
          </div>
        ))}
      </section>

      {/* Footer */}
      <footer className="landing-footer">
        <span className="landing-wordmark" style={{ opacity: 0.4, fontSize: '12px' }}>Hackthletes</span>
        <span style={{ color: 'rgba(245,240,232,0.25)', fontSize: '11px' }}>
          Built with LangGraph · Groq · FastAPI · React
        </span>
      </footer>
    </div>
  )
}
