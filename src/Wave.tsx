import { useEffect, useRef } from 'react'

// Three translucent line fields plus a seeded point cloud. Draw in local coordinates
// so that the ridges stay intact as the window changes size.
export function Wave() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    let frame = 0,
      prev = -1,
      visible = true,
      t = 0
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let seed = 39
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const stars = Array.from({ length: 410 }, () => [rand(), rand(), rand(), rand()])
    const ridge = (x: number, v: number, layer: number) => {
      const bell = (p: number, w: number) => Math.exp(-Math.pow((x - p) / w, 2))
      const breath = Math.sin(t * 0.75 + v * 1.4 + layer) * 0.017
      if (layer === 0)
        return (
          0.86 -
          0.38 * bell(0.37 + v * 0.12, 0.24) -
          0.52 * bell(0.87 + v * 0.14, 0.23) +
          v * 0.3 +
          0.048 * Math.sin(x * 13 + t * 0.4) +
          breath
        )
      if (layer === 1)
        return (
          0.84 -
          0.17 * bell(0.29 - v * 0.12, 0.16) -
          (0.66 - v * 0.15) * bell(0.68 + v * 0.22 + breath, 0.16 + v * 0.07) +
          0.032 * Math.sin(20 * x - v * 5 + t * 0.45) +
          0.22 * v
        )
      return (
        0.95 -
        (0.24 + v * 0.16) * bell(0.46 + v * 0.18, 0.185) -
        0.37 * bell(1.05 - v * 0.04, 0.15) +
        v * 0.3 +
        0.032 * Math.sin(17 * x + v * 4 + t * 0.5) +
        breath
      )
    }
    function render() {
      const w = canvas.width,
        h = canvas.height
      ctx.clearRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'
      for (const [x, y, r, a] of stars) {
        ctx.fillStyle = 'rgba(166,163,255,' + (0.1 + a * 0.65) + ')'
        ctx.beginPath()
        ctx.arc(x * w, y * h, (r * h) / 330 + 0.32, 0, Math.PI * 2)
        ctx.fill()
      }
      for (let layer = 0; layer < 3; layer++) {
        const colors = [
          ['#38278c', '#6248ee', '#9266ff', '#4225a6'],
          ['#5739bb', '#9762ff', '#c4aaff', '#657bff'],
          ['#4631b4', '#7761fc', '#5d85ff', '#62b6ff'],
        ][layer]
        const gradient = ctx.createLinearGradient(0, 0, w, 0)
        colors.forEach((c, i) => gradient.addColorStop([0, 0.42, 0.71, 1][i], c))
        ctx.strokeStyle = gradient
        const rows = layer === 1 ? 62 : 42
        for (let j = 0; j < rows; j++) {
          const v = j / rows
          ctx.beginPath()
          for (let i = 0; i <= 200; i++) {
            const x = i / 200
            const y = ridge(x, v, layer)
            ctx.lineTo(x * w, y * h)
          }
          ctx.globalAlpha = (0.16 + 0.44 * Math.pow(1 - v, 2)) * (layer === 0 ? 0.64 : 1)
          ctx.lineWidth = (layer === 1 ? 0.003 : 0.0023) * h
          ctx.stroke()
          if (j % 4 === 0) {
            ctx.globalAlpha = 0.046
            ctx.lineWidth = h * 0.028
            ctx.stroke()
          }
        }
        ctx.fillStyle = gradient
        for (let i = 0; i < 125; i++) {
          const x = i / 125
          for (let q = 0; q < 19; q++) {
            const v = q / 18
            const y = ridge(x, v, layer)
            ctx.globalAlpha = 0.08 + Math.pow(Math.sin(x * 42 + v * 8 + t + layer), 10) * 0.49
            const r = h * (layer === 0 ? 0.0024 : 0.0033)
            ctx.fillRect(x * w, y * h, r, r)
          }
        }
      }
      ctx.globalAlpha = 1
    }
    function tick(time: number) {
      if (time - prev >= 65 && !motion.matches && visible && !document.hidden) {
        t = time * 0.00056
        render()
        prev = time
      }
      if (!motion.matches && visible) frame = requestAnimationFrame(tick)
    }
    function start() {
      cancelAnimationFrame(frame)
      render()
      frame = requestAnimationFrame(tick)
    }
    const size = new ResizeObserver(() => {
      const dpr = Math.min(devicePixelRatio, 2)
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr))
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr))
      start()
    })
    const view = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      start()
    })
    size.observe(canvas)
    view.observe(canvas)
    motion.addEventListener('change', start)
    return () => {
      size.disconnect()
      view.disconnect()
      motion.removeEventListener('change', start)
      cancelAnimationFrame(frame)
    }
  }, [])
  return <canvas className="wave" ref={ref} aria-hidden="true" />
}
