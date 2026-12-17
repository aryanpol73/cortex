import { useState } from 'react'
import { ArrowUpRight, ChevronRight, Link2, Pencil, Waypoints } from 'lucide-react'
import { type Actions, type State, type Workspace, palette, count } from './model'
import { Empty, Heading, ProjectIcon } from './ui'

function shared(a: Workspace, b: Workspace) {
  const tags = a.tags
    .filter((t) => b.tags.some((o) => o.toLowerCase() === t.toLowerCase()))
    .map((t) => '#' + t)
  const apps = a.items
    .filter((i) => i.type === 'app' && b.items.some((o) => o.type === 'app' && o.target === i.target))
    .map((i) => i.name)
  const links = a.items
    .filter((i) => i.type === 'link' && b.items.some((o) => o.type === 'link' && o.name === i.name))
    .map((i) => i.name)
  return [...new Set([...tags, ...apps, ...links])]
}
export function Connections({ state, a }: { state: State; a: Actions }) {
  const [key, setKey] = useState(state.active)
  const center = state.workspaces.find((w) => w.id === key) || state.workspaces[0]
  const related = state.workspaces
    .filter((w) => w !== center)
    .map((w) => ({ w, why: shared(w, center) }))
    .sort((a, b) => b.why.length - a.why.length)
  const nodes = related.filter((n) => n.why.length).slice(0, 8)
  const points = nodes.map((_, i) => {
    const angle =
      nodes.length === 1
        ? 0
        : (Math.PI * 2 * i) / nodes.length + (nodes.length === 2 ? Math.PI * 0.78 : -Math.PI / 2)
    return { x: 50 + Math.cos(angle) * 34, y: 50 + Math.sin(angle) * 34 }
  })
  return (
    <>
      <Heading title="Connections" subtitle="Explore shared tags, apps, and websites.">
        <select
          aria-label="Center workspace"
          value={center.id}
          onChange={(e) => setKey(e.target.value)}
        >
          {state.workspaces.map((w) => (
            <option value={w.id} key={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </Heading>
      <div className="graph-layout panel">
        <div className="graph">
          <div className="rings" />
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            {points.map(({ x, y }, i) => (
              <g key={nodes[i].w.id}>
                <path
                  d={
                    'M50 50 Q' +
                    ((50 + x) / 2 + (y - 50) * 0.18) +
                    ' ' +
                    ((50 + y) / 2 - (x - 50) * 0.18) +
                    ' ' +
                    x +
                    ' ' +
                    y
                  }
                  fill="none"
                  stroke={palette[nodes[i].w.tint]}
                  strokeWidth=".32"
                  opacity=".5"
                />
                {points
                  .slice(0, i)
                  .map(
                    (p, j) =>
                      shared(nodes[i].w, nodes[j].w).length > 0 && (
                        <line
                          key={j}
                          x1={p.x}
                          y1={p.y}
                          x2={x}
                          y2={y}
                          stroke="#aaa0f5"
                          opacity=".35"
                          strokeWidth=".2"
                          strokeDasharray="1 1"
                        />
                      ),
                  )}
              </g>
            ))}
          </svg>
          <button
            className="graph-node center"
            onClick={() => a.choose(center.id, true)}
            title={'Open ' + center.name}
          >
            <ProjectIcon w={center} />
            <strong className="ellipsis">{center.name}</strong>
          </button>
          {nodes.map(({ w, why }, i) => (
            <button
              key={w.id}
              title={why.join(' · ')}
              onClick={() => setKey(w.id)}
              className="graph-node"
              style={{ left: points[i].x + '%', top: points[i].y + '%' }}
            >
              <ProjectIcon w={w} />
              <span className="ellipsis">{w.name}</span>
            </button>
          ))}
          <small className="graph-caption">
            <Waypoints size={14} />
            {nodes.length
              ? count(nodes.length, 'neighbor') + ' shown · Select a node to refocus'
              : 'No shared items yet'}
          </small>
        </div>
        <div className="graph-side">
          <div className="line">
            <h2 className="ellipsis">{center.name}</h2>
            <button
              className="icon"
              title="Edit tags"
              onClick={() => a.modal({ type: 'edit', w: center })}
            >
              <Pencil size={16} />
            </button>
          </div>
          <div className="line tags">
            {center.tags.map((t) => (
              <span key={t}>#{t}</span>
            ))}
          </div>
          <button className="text-btn" onClick={() => a.choose(center.id, true)}>
            Open workspace <ArrowUpRight size={15} />
          </button>
          <div className="eyebrow">Other workspaces</div>
          {related.length ? (
            related.map(({ w, why }) => (
              <button className="row" key={w.id} onClick={() => setKey(w.id)}>
                <ProjectIcon w={w} small />
                <span className="row-main">
                  <span className="ellipsis">{w.name}</span>
                  <small className="wrap">{why.length ? why.join(' · ') : 'No shared items'}</small>
                </span>
                <ChevronRight size={14} />
              </button>
            ))
          ) : (
            <Empty
              title="Add another workspace"
              body="Save the same app, domain, or tag in both to see a connection."
              icon={Link2}
            />
          )}
        </div>
      </div>
    </>
  )
}
