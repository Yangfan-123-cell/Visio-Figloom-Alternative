import { tr } from './i18n'
import { useRef, useState, useMemo, useLayoutEffect, type RefObject, type PointerEvent as PE } from 'react'
import { formatEdge, type Format } from './format'
import { paperBounds } from './expand'
import { ShapeArt, EdgeArt } from './art'
import {
  bounds,
  edge,
  inside,
  isGlyph,
  move,
  pathOf,
  selectedGroup,
  sides,
  type Edge,
  type End,
  type Kind,
  type Project,
  type Shape,
} from './model'
import { nearestSide, port, type Point, type Rect } from './routing'
import {
  rectangle,
  resizeHandles,
  resized,
  scaleOf,
  snapTo,
  toWorld,
  zoomAt,
  type Edit,
  type Guides,
  type Mode,
  type Settings,
  type Stage,
  type View,
} from './editor'

type Props = {
  doc: Project
  ids: string[]
  select: (ids: string[]) => void
  commit: Edit
  mode: Mode
  defaults: Format
  reset: () => void
  stage: Stage
  view: View
  setView: (v: View) => void
  settings: Settings
  svg: RefObject<SVGSVGElement | null>
  space: boolean
  add: (k: Kind, p?: Point, options?: Partial<Shape>) => void
  openText: (id: string) => void
  dropFile: (file: File, p: Point) => void
  dropAsset: (id: string, p: Point) => void
  context: (p: Point) => void
}
type Drag = (
  | { type: 'move'; ids: string[] }
  | { type: 'resize'; dir: string; n: Shape }
  | { type: 'pan'; view: View }
  | { type: 'box'; keep: string[] }
  | { type: 'create'; kind: Kind }
  | { type: 'wire'; e: Edge; part: 'start' | 'end'; fresh: boolean }
  | { type: 'waypoint'; e: Edge; index: number; origin: Point }
) & { start: Point; client: Point }
const accent = '#009b87'
function targetId(t: EventTarget) {
  return t instanceof Element ? (t.closest('[data-item]')?.getAttribute('data-item') ?? '') : ''
}
export function Board(props: Props) {
  const {
    doc,
    mode: { tool, line },
    ids,
    view,
    stage,
    setView,
    select,
    commit,
    settings,
    space,
    reset,
  } = props
  const [hover, setHover] = useState('')
  const [guides, setGuides] = useState<Guides>({})
  const [box, setBox] = useState<Rect>()
  const [draft, setDraft] = useState<Project>()
  const [drag, setDrag] = useState<Drag>()
  const [target, setTarget] = useState<End>()
  const changed = useRef<Project | undefined>(undefined)
  const active = useRef<number | null>(null)
  const follow = useRef<(Point & { altKey: boolean; shiftKey: boolean }) | null>(null)
  const curr = draft ?? doc
  const nodes = useMemo(() => new Map(curr.nodes.map((n) => [n.id, n])), [curr.nodes])
  const chosen = curr.nodes.filter((n) => ids.includes(n.id))
  const solo = chosen.length === 1 && ids.length === 1 ? chosen[0] : undefined
  const link = ids.length === 1 ? curr.edges.find((e) => e.id === ids[0]) : undefined
  const linePath = link ? pathOf(nodes, link) : undefined
  const scale = scaleOf(doc, stage) * view.zoom
  const paper =
    draft || drag?.type === 'create'
      ? paperBounds(curr, drag?.type === 'create' ? box : undefined)
      : { x: 0, y: 0, w: doc.width, h: doc.height }
  const left = (stage.w - doc.width * scale) / 2 + view.x
  const top = (stage.h - doc.height * scale) / 2 + view.y
  const hand = tool === 'hand' || space
  const drawingCurve = tool === 'link' && line === 'curve'
  function world(e: { clientX: number; clientY: number; currentTarget: Element }) {
    const r = e.currentTarget.getBoundingClientRect()
    return toWorld({ x: e.clientX - r.left, y: e.clientY - r.top }, view, doc, stage)
  }
  function anchor(p: Point): End {
    // 优先吸附到形状内部；靠近锚点也能捕获，避免鼠标必须精确落到边缘。
    const candidates = [...doc.nodes]
      .reverse()
      .sort((a, b) => Number(a.kind === 'frame') - Number(b.kind === 'frame'))
    const n =
      candidates.find(
        (s) =>
          inside(s, p) &&
          (s.kind !== 'frame' ||
            s.fill !== 'none' ||
            Math.min(p.x - s.x, s.x + s.w - p.x, p.y - s.y, s.y + s.h - p.y) < 8 / scale),
      ) ??
      candidates.find((s) => {
        const q = port(s, nearestSide(s, p))
        return Math.hypot(q.x - p.x, q.y - p.y) < 12 / scale
      })
    return n ? { id: n.id, side: nearestSide(n, p) } : p
  }
  function down(e: PE<HTMLDivElement>) {
    if (e.button === 2 || active.current !== null) return
    const el = e.target as Element
    const handle = drawingCurve ? null : el.getAttribute('data-handle')
    const start = world(e)
    const base = { start, client: { x: e.clientX, y: e.clientY } }
    const id = targetId(el)
    const n = nodes.get(id)
    active.current = e.pointerId
    e.currentTarget.setPointerCapture(e.pointerId)
    if (hand || e.button === 1) {
      setDrag({ ...base, type: 'pan', view })
      return
    }
    if (handle === 'start' || handle === 'end') {
      if (link) setDrag({ ...base, type: 'wire', part: handle, e: link, fresh: false })
    } else if (handle?.startsWith('via') && link && linePath) {
      const index = Number(handle.slice(3))
      const origin = link.via?.[index] ?? linePath.label
      setDrag({ ...base, type: 'waypoint', e: link, index, origin })
    } else if (handle && solo) {
      setDrag({ ...base, type: 'resize', dir: handle, n: solo })
    } else if (tool === 'link' || el.hasAttribute('data-port')) {
      const owner = el.getAttribute('data-owner')
      const a = owner ? { id: owner, side: sides[Number(el.getAttribute('data-port'))] } : anchor(start)
      const wire = edge(line === 'curve' && e.altKey ? start : a, start, {
        kind: line,
        ...formatEdge(props.defaults),
      })
      setDrag({ ...base, type: 'wire', part: 'end', e: wire, fresh: true })
      select([])
    } else if (tool !== 'select') {
      setDrag({ ...base, type: 'create', kind: tool })
    } else if (id) {
      const group = n && !e.altKey ? selectedGroup(doc, n) : [id]
      const multi = e.shiftKey || e.ctrlKey || e.metaKey
      const next = multi
        ? ids.includes(id)
          ? ids.filter((key) => !group.includes(key))
          : [...new Set([...ids, ...group])]
        : ids.includes(id) && !e.altKey
          ? ids
          : group
      select(next)
      if (next.includes(id) && !n?.locked) setDrag({ ...base, type: 'move', ids: next })
    } else {
      const keep = e.shiftKey ? ids : []
      select(keep)
      setDrag({ ...base, type: 'box', keep })
    }
  }
  function pointerMove(e: PE<HTMLDivElement>) {
    if (!drag) {
      setHover(targetId(e.target))
      return
    }
    if (active.current !== e.pointerId) return
    const dx = e.clientX - drag.client.x,
      dy = e.clientY - drag.client.y
    if (drag.type === 'pan') {
      setView({ ...drag.view, x: drag.view.x + dx, y: drag.view.y + dy })
      return
    }
    if (Math.hypot(dx, dy) < 2 && !changed.current) return
    const rect = e.currentTarget.getBoundingClientRect()
    follow.current = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      altKey: e.altKey,
      shiftKey: e.shiftKey,
    }
    updateDrag(drag, world(e), e)
  }
  // 画布移动时按图纸坐标重算位移，鼠标停在可视区边缘也能继续向外拖。
  useLayoutEffect(() => {
    const cursor = follow.current
    if (!drag || !cursor || doc.autoExpand === false || drag.type === 'pan' || drag.type === 'box') return
    function velocity(v: number, length: number) {
      const limit = 24
      return (
        Math.min(9, Math.max(0, (limit - v) * 0.38)) - Math.min(9, Math.max(0, (v - length + limit) * 0.38))
      )
    }
    const vx = velocity(cursor.x, stage.w),
      vy = velocity(cursor.y, stage.h)
    if (!vx && !vy) return
    const frame = requestAnimationFrame(() => {
      if (active.current === null || follow.current !== cursor) return
      const nextView = { ...view, x: view.x + vx, y: view.y + vy }
      setView(nextView)
      updateDrag(drag, toWorld(cursor, nextView, doc, stage), cursor)
    })
    return () => cancelAnimationFrame(frame)
  })
  function updateDrag(drag: Drag, p: Point, e: { altKey: boolean; shiftKey: boolean }) {
    let delta = { x: p.x - drag.start.x, y: p.y - drag.start.y }
    let next = doc
    if (drag.type === 'box' || drag.type === 'create') {
      setBox(rectangle(drag.start, p))
      return
    }
    if (drag.type === 'move') {
      const shapes = doc.nodes.filter((n) => drag.ids.includes(n.id) && !n.locked)
      if (shapes.length && settings.snap && !e.altKey) {
        const snap = snapTo(doc, shapes, delta, 5 / scale, settings.grid)
        setGuides(snap.guides)
        delta = snap.shift
      } else setGuides({})
      next = move(doc, drag.ids, delta.x, delta.y)
    }
    if (drag.type === 'resize') {
      const rect = resized(drag.n, drag.dir, delta, e.shiftKey || drag.n.kind === 'image')
      next = { ...doc, nodes: doc.nodes.map((n) => (n.id === drag.n.id ? { ...n, ...rect } : n)) }
    }
    if (drag.type === 'wire') {
      const end = e.altKey ? p : anchor(p)
      setTarget(end)
      const wire = { ...drag.e, [drag.part]: end }
      next = {
        ...doc,
        edges: drag.fresh ? [...doc.edges, wire] : doc.edges.map((a) => (a.id === wire.id ? wire : a)),
      }
    }
    if (drag.type === 'waypoint') {
      const via = [...(drag.e.via ?? [])]
      // 按相对位移更新，按住手柄边缘也不会在首次移动时跳到鼠标中心。
      via[drag.index] = { x: drag.origin.x + delta.x, y: drag.origin.y + delta.y }
      next = { ...doc, edges: doc.edges.map((a) => (a.id === drag.e.id ? { ...a, via } : a)) }
    }
    changed.current = next
    setDraft(next)
  }
  function cancel() {
    follow.current = null
    setDrag(undefined)
    setDraft(undefined)
    setBox(undefined)
    setGuides({})
    setHover('')
    setTarget(undefined)
    changed.current = undefined
    active.current = null
  }
  function up(e: PE<HTMLDivElement>) {
    if (e.pointerId !== active.current) return
    if (drag?.type === 'box' && box) {
      const shapes = doc.nodes.filter(
        (n) => !n.locked && inside(box, n) && inside(box, { x: n.x + n.w, y: n.y + n.h }),
      )
      select([...new Set([...drag.keep, ...shapes.flatMap((n) => selectedGroup(doc, n))])])
    } else if (drag?.type === 'create') {
      if (box && box.w * scale > 8 && box.h * scale > 8) {
        props.add(drag.kind, drag.start, box)
      } else props.add(drag.kind, drag.start)
      reset()
    } else if (drag?.type === 'wire' && changed.current) {
      const wire = changed.current.edges.find((a) => a.id === drag.e.id)
      if (wire && !('id' in wire.start && 'id' in wire.end && wire.start.id === wire.end.id))
        commit(changed.current, [wire.id])
      reset()
    } else if (changed.current) commit(changed.current)
    cancel()
  }
  const drawShape = (n: Shape) => (
    <g
      key={n.id}
      data-item={n.id}
      transform={`translate(${n.x} ${n.y})`}
      style={{ cursor: hand || tool !== 'select' ? 'inherit' : n.locked ? 'default' : 'move' }}
    >
      <ShapeArt n={n} />
      {(n.kind !== 'frame' || n.fill !== 'none') && (
        <g data-ui="">
          <rect width={n.w} height={n.h} fill="transparent" />
        </g>
      )}
    </g>
  )
  const connection = drag?.type === 'wire'
  const pointOwner = connection
    ? target && 'id' in target
      ? nodes.get(target.id)
      : null
    : !drag && !hand && (tool === 'select' || tool === 'link')
      ? (nodes.get(hover) ?? solo)
      : null
  function outline(r: Rect, dash = false) {
    return (
      <rect
        x={r.x}
        y={r.y}
        width={r.w}
        height={r.h}
        stroke={accent}
        fill="none"
        strokeWidth={1.5 / scale}
        strokeDasharray={dash ? 4 / scale : undefined}
        pointerEvents="none"
      />
    )
  }
  return (
    <div
      role="application"
      aria-label={tr('绘图区域')}
      className={`stage ${settings.points ? 'dots' : ''}`}
      style={{
        cursor:
          drag?.type === 'pan' ? 'grabbing' : hand ? 'grab' : tool === 'select' ? 'default' : 'crosshair',
        backgroundPosition: `${view.x}px ${view.y}px`,
      }}
      onPointerDown={down}
      onPointerMove={pointerMove}
      onPointerUp={up}
      onPointerCancel={cancel}
      onPointerLeave={() => setHover('')}
      onLostPointerCapture={cancel}
      onDoubleClick={(e) => {
        const id = targetId(document.elementFromPoint(e.clientX, e.clientY) ?? e.target)
        const n = nodes.get(id)
        if (
          !hand &&
          tool === 'select' &&
          id &&
          !n?.locked &&
          (!n || (!isGlyph(n.kind) && n.kind !== 'image'))
        ) {
          select([id])
          props.openText(id)
        }
      }}
      onDrop={(e) => {
        e.preventDefault()
        const k = e.dataTransfer.getData('application/figloom')
        const asset = e.dataTransfer.getData('application/figloom-asset')
        if (asset) props.dropAsset(asset, world(e))
        else if (k) props.add(k as Kind, world(e))
        else if (e.dataTransfer.files[0]) props.dropFile(e.dataTransfer.files[0], world(e))
      }}
      onDragOver={(e) => e.preventDefault()}
      onContextMenu={(e) => {
        e.preventDefault()
        const id = targetId(e.target)
        if (id && !ids.includes(id)) {
          const n = nodes.get(id)
          select(n && !e.altKey ? selectedGroup(doc, n) : [id])
        }
        props.context({ x: e.clientX, y: e.clientY })
      }}
      onWheel={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        setView(
          zoomAt(view, view.zoom * Math.exp(-e.deltaY * 0.0018), {
            x: e.clientX - r.left - stage.w / 2,
            y: e.clientY - r.top - stage.h / 2,
          }),
        )
      }}
    >
      <div
        className="sheet-shadow"
        style={{
          left: left + paper.x * scale,
          top: top + paper.y * scale,
          width: paper.w * scale,
          height: paper.h * scale,
        }}
      />
      <div className="artboard" style={{ left, top, width: doc.width * scale, height: doc.height * scale }}>
        <svg
          ref={props.svg}
          width={doc.width}
          height={doc.height}
          viewBox={`0 0 ${doc.width} ${doc.height}`}
          xmlns="http://www.w3.org/2000/svg"
          style={{ width: '100%', height: '100%', overflow: 'visible', display: 'block' }}
        >
          <title>{doc.name}</title>
          <rect data-bg="" x={paper.x} y={paper.y} width={paper.w} height={paper.h} fill={doc.background} />
          {settings.grid && (
            <g data-ui="">
              <defs>
                <pattern id="grid" width={20} height={20} patternUnits="userSpaceOnUse">
                  <path d="M20 0H0V20" fill="none" stroke="#95acbc" opacity=".45" />
                </pattern>
              </defs>
              <rect x={paper.x} y={paper.y} width={paper.w} height={paper.h} fill="url(#grid)" />
            </g>
          )}
          <g data-content="">
            {curr.nodes.filter((n) => n.kind === 'frame').map(drawShape)}
            {curr.edges.map((e) => {
              const path = pathOf(nodes, e)
              return (
                <g
                  key={e.id}
                  data-item={e.id}
                  style={{ cursor: tool === 'select' && !hand ? 'pointer' : 'inherit' }}
                >
                  <EdgeArt e={e} d={path.d} label={path.label} background={curr.background} />
                  <g data-ui="">
                    <path
                      d={path.d}
                      fill="none"
                      stroke={ids.includes(e.id) || hover === e.id ? accent : 'transparent'}
                      opacity=".22"
                      strokeWidth={Math.max(12 / scale, e.sw * 2)}
                    />
                  </g>
                </g>
              )
            })}
            {curr.nodes.filter((n) => n.kind !== 'frame').map(drawShape)}
          </g>
          <g data-ui="">
            {chosen.map((n) => (
              <g key={n.id}>{outline(n, chosen.length > 1 || !!n.locked)}</g>
            ))}
            {chosen.length > 1 && outline(bounds(chosen))}
            {solo &&
              !solo.locked &&
              resizeHandles.map((dir) => {
                const x = solo.x + solo.w * (dir.includes('w') ? 0 : dir.includes('e') ? 1 : 0.5)
                const y = solo.y + solo.h * (dir.includes('n') ? 0 : dir.includes('s') ? 1 : 0.5)
                return (
                  <rect
                    key={dir}
                    x={x - 4 / scale}
                    y={y - 4 / scale}
                    width={8 / scale}
                    height={8 / scale}
                    rx={1.5 / scale}
                    fill="white"
                    stroke={accent}
                    strokeWidth={1.3 / scale}
                    data-handle={dir}
                    cursor={`${dir}-resize`}
                  />
                )
              })}
            {pointOwner && (
              <>
                {!ids.includes(pointOwner.id) && outline(pointOwner)}
                {sides.map((side, i) => {
                  const pt = port(pointOwner, side)
                  const offset = pointOwner === solo && !connection && tool === 'select' ? 13 / scale : 0
                  return (
                    <circle
                      key={side}
                      data-port={i}
                      data-owner={pointOwner.id}
                      data-item={pointOwner.id}
                      cx={pt.x + offset * [-1, 0, 1, 0][i]}
                      cy={pt.y + offset * [0, -1, 0, 1][i]}
                      r={(target && 'id' in target && target.side === side ? 6 : 4.2) / scale}
                      fill={accent}
                      stroke="white"
                      strokeWidth={1.4 / scale}
                      cursor="crosshair"
                    />
                  )
                })}
              </>
            )}
            {linePath && link && !drawingCurve && (
              <>
                {(['start', 'end'] as const).map((which) => (
                  <circle
                    key={which}
                    cx={linePath[which].x}
                    cy={linePath[which].y}
                    data-handle={which}
                    fill="white"
                    stroke={accent}
                    strokeWidth={2 / scale}
                    r={5 / scale}
                    cursor="crosshair"
                  />
                ))}
                {(link.via?.length ? link.via : [linePath.label]).map((p, i) => (
                  <circle
                    key={link.kind === 'curve' && i === 0 ? 'curve' : `${p.x}-${p.y}-${String(i)}`}
                    cx={p.x}
                    cy={p.y}
                    r={(link.kind === 'curve' ? 6 : 4.5) / scale}
                    data-item={link.id}
                    data-handle={`via${i}`}
                    stroke="white"
                    fill={accent}
                    strokeWidth={1 / scale}
                    cursor={link.kind === 'curve' ? 'grab' : 'move'}
                  >
                    <title>{link.kind === 'curve' ? tr('拖动调整曲线弧度') : tr('拖动调整连线路径')}</title>
                  </circle>
                ))}
              </>
            )}
            {box && (
              <rect
                x={box.x}
                y={box.y}
                width={box.w}
                height={box.h}
                stroke={accent}
                strokeWidth={1 / scale}
                fill={accent}
                fillOpacity=".09"
              />
            )}
            {guides.x !== undefined && (
              <path stroke="#ed5794" strokeWidth={1 / scale} d={`M${guides.x} 0v${doc.height}`} />
            )}
            {guides.y !== undefined && (
              <path stroke="#ed5794" strokeWidth={1 / scale} d={`M0 ${guides.y}h${doc.width}`} />
            )}
          </g>
        </svg>
      </div>
    </div>
  )
}
