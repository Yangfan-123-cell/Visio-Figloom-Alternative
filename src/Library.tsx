import { tr, type Message, english } from './i18n'
import { memo, useState, type ReactNode } from 'react'
import {
  ChevronDown,
  Search,
  LockKeyhole,
  LockKeyholeOpen,
  Layers,
  Shapes,
  MoveRight,
  ImagePlus,
  X,
  Type,
  Sigma,
  BookMarked,
} from 'lucide-react'
import { ShapeArt } from './art'
import { labels, node, isGlyph, type basic, type Kind, type Project } from './model'

const Thumb = memo(function Thumb({ kind, small = false }: { kind: Kind; small?: boolean }) {
  if (kind === 'image') return <ImagePlus size={19} />
  if (kind === 'text') return <Type size={18} />
  if (kind === 'math') return <Sigma size={18} />
  const n = node(kind)
  const width = small ? 20 : 34
  const height = small ? 17 : 26
  if (!isGlyph(kind)) {
    n.fill = 'none'
    n.stroke = '#374456'
    if (n.w / n.h >= 2 && kind !== 'semicircle') {
      n.w = 120
      n.h = 80
    }
    if (kind === 'upArrow' || kind === 'downArrow' || kind === 'verticalDouble') n.w = 96
    if (kind === 'bracket' || kind === 'bracketRight') n.w = 54
    if (kind === 'round' || kind === 'frame') n.radius = 19
  }
  // 保留两像素边距，并根据图元比例折算描边，避免细长图标的线条过轻。
  const scale = Math.min((width - 4) / n.w, (height - 4) / n.h)
  const pad = 2 / scale
  n.sw = (small ? 1.2 : 1.55) / scale
  return (
    <svg
      width={width}
      height={height}
      viewBox={`-${pad} -${pad} ${n.w + 2 * pad} ${n.h + 2 * pad}`}
      aria-hidden="true"
    >
      <ShapeArt n={n} />
    </svg>
  )
})
type Basic = keyof typeof basic
const sections: [Message, Basic[]][] = [
  [
    '基本形状',
    [
      'rect',
      'round',
      'ellipse',
      'circle',
      'triangle',
      'rightTriangle',
      'diamond',
      'parallel',
      'trapezoid',
      'semicircle',
      'ring',
      'cross',
    ],
  ],
  ['多边形', ['pentagon', 'hex', 'heptagon', 'octagon', 'decagon', 'star', 'star4', 'star8']],
  [
    '箭头',
    [
      'arrow',
      'leftArrow',
      'upArrow',
      'downArrow',
      'double',
      'verticalDouble',
      'fourWay',
      'chevron',
      'curveRight',
      'curveLeft',
      'uTurn',
      'circularArrow',
      'bentRight',
      'bentLeft',
      'arcRight',
      'arcLeft',
    ],
  ],
  ['流程图', ['terminator', 'subprocess', 'cylinder', 'paper', 'manualInput', 'delay', 'display', 'offPage']],
  ['标注', ['note', 'cloud', 'callout', 'ovalCallout', 'bracket', 'bracketRight', 'flag', 'frame']],
]
const aliases: Partial<Record<Basic, string>> = {
  rect: 'rectangle process 流程 处理',
  round: 'rounded rectangle',
  ellipse: 'oval',
  cross: 'plus 加号',
  diamond: '判断 条件 分支 decision branch',
  parallel: '输入 输出 数据 input output data',
  cylinder: '数据库 存储 database',
  pentagon: '5边形',
  hex: 'hexagon 6边形',
  heptagon: '7边形',
  octagon: '8边形',
  decagon: '10边形',
  star: '五角星',
  arrow: 'right arrow',
  double: '双头箭头',
  curveRight: 'curved arrow 曲线箭头 右弯箭头',
  curveLeft: 'curved arrow 曲线箭头 左弯箭头',
  arcRight: 'curved arrow 曲线箭头 弧线箭头',
  arcLeft: 'curved arrow 曲线箭头 弧线箭头',
  uTurn: '掉头 回转 u-turn u形 u型',
  circularArrow: '循环',
  paper: 'document 文件',
  callout: 'speech bubble 对话框 气泡',
  ovalCallout: 'speech bubble 对话框 气泡',
  bracket: '左花括号',
  frame: '容器 虚线框',
}
export function Library({
  tab,
  setTab,
  assets,
  add,
  doc,
  ids,
  select,
  lock,
}: {
  tab: number
  setTab: (tab: number) => void
  assets: ReactNode
  add: (k: Kind) => void
  doc: Project
  ids: string[]
  select: (ids: string[]) => void
  lock: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const [folded, fold] = useState<string[]>([])
  const q = query.trim().toLowerCase()
  const matches = sections
    .map(([title, kinds]) => ({
      title,
      visible: kinds.filter((k) =>
        [title, english[title], k, labels[k], english[labels[k]], aliases[k]]
          .join(' ')
          .toLowerCase()
          .includes(q),
      ),
    }))
    .filter(({ visible }) => visible.length)
  const layers = [
    ...doc.nodes.filter((n) => n.kind === 'frame'),
    ...doc.edges,
    ...doc.nodes.filter((n) => n.kind !== 'frame'),
  ].reverse()
  return (
    <>
      <div className="tabs">
        {[tr('图形库'), tr('素材'), tr('图层')].map((t, i) => (
          <button
            type="button"
            key={t}
            className={tab === i ? 'current' : ''}
            aria-pressed={tab === i}
            onClick={() => {
              setTab(i)
              setQuery('')
            }}
          >
            {[<Shapes key="shape" />, <BookMarked key="book" />, <Layers key="layers" />][i]}
            {t}
          </button>
        ))}
      </div>
      {tab === 1 ? (
        assets
      ) : (
        <>
          <label className="search">
            <Search />
            <input
              placeholder={tab ? tr('搜索图层') : tr('搜索图形')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button type="button" title={tr('清空搜索')} onClick={() => setQuery('')}>
                <X />
              </button>
            )}
          </label>
          <div className="scroll">
            {tab === 0 ? (
              <>
                {matches.map(({ title, visible }) => {
                  const closed = folded.includes(title) && !q
                  return (
                    <div className="collection" key={title}>
                      <button
                        type="button"
                        className="collapse"
                        aria-expanded={!closed}
                        onClick={() => fold(closed ? folded.filter((t) => t !== title) : [...folded, title])}
                      >
                        {tr(title)}
                        <ChevronDown style={{ transform: closed ? 'rotate(-90deg)' : '' }} />
                      </button>
                      {!closed && (
                        <div className="tiles basics">
                          {visible.map((k) => (
                            <button
                              type="button"
                              key={k}
                              title={tr(labels[k])}
                              aria-label={tr(labels[k])}
                              draggable
                              onDragStart={(e) => {
                                e.dataTransfer.effectAllowed = 'copy'
                                e.dataTransfer.setData('application/figloom', k)
                              }}
                              onClick={() => add(k)}
                            >
                              <Thumb kind={k} />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
                {!matches.length && <div className="quiet">{tr('没有匹配的图形')}</div>}
              </>
            ) : (
              layers.map((n) => {
                const name = n.text || ('x' in n ? tr(labels[n.kind]) : tr('连线'))
                if (!name.toLowerCase().includes(q)) return null
                return (
                  <div key={n.id} className={`layer ${ids.includes(n.id) ? 'active' : ''}`}>
                    <button
                      type="button"
                      title={name}
                      onClick={(e) => select(e.shiftKey ? [...new Set([...ids, n.id])] : [n.id])}
                    >
                      {'x' in n ? <Thumb kind={n.kind} small /> : <MoveRight />}
                      <span>{name}</span>
                    </button>
                    {'x' in n && (
                      <button
                        type="button"
                        className="tiny"
                        title={n.locked ? tr('解锁') : tr('锁定')}
                        onClick={() => lock(n.id)}
                      >
                        {n.locked ? <LockKeyhole /> : <LockKeyholeOpen />}
                      </button>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </>
      )}
    </>
  )
}
