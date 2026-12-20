import { tr } from './i18n'
import type { ReactNode } from 'react'
import { ColorPicker } from './ColorPicker'
import { applyFormat, hasFill } from './format'
import {
  SlidersHorizontal,
  Scan,
  LockKeyhole,
  LockKeyholeOpen,
  Trash2,
  Copy,
  ArrowUpToLine,
  ArrowDownToLine,
} from 'lucide-react'
import { isGlyph, labels, clamp, type Shape, type Edge, type Project } from './model'
import type { Settings, Edit } from './editor'
import { Preview } from './art'

export function Num({
  value,
  onChange,
  label,
  min = -1e6,
  max = 1e6,
  step = 1,
  suffix,
}: {
  value: number
  onChange: (v: number) => void
  label: string
  min?: number
  max?: number
  step?: number
  suffix?: string
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        key={value}
        aria-label={label}
        type="number"
        defaultValue={Number(value.toFixed(2))}
        min={min}
        max={max}
        step={step}
        onBlur={(e) => {
          const el = e.currentTarget
          if (el.value && Number.isFinite(el.valueAsNumber) && el.valueAsNumber !== Number(value.toFixed(2)))
            onChange(clamp(el.valueAsNumber, min, max))
          el.value = String(Number(value.toFixed(2)))
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
      {suffix && <span>{suffix}</span>}
    </label>
  )
}
export function Toggle({
  value,
  onChange,
  children,
}: {
  value: boolean
  onChange: (v: boolean) => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      className="toggle"
      onClick={() => onChange(!value)}
    >
      {children}
      <i />
    </button>
  )
}

function Color({
  value,
  set,
  label,
  transparent,
}: {
  value: string
  set: (s: string) => void
  label: string
  transparent?: boolean
}) {
  return (
    <div className="spread">
      <span>{label}</span>
      <div className="color">
        <ColorPicker compact label={tr('属性{0}', label)} value={value} set={set} transparent={transparent} />
        <input
          key={value}
          aria-label={tr('{0}色值', label)}
          defaultValue={value === 'none' ? tr('透明') : value.slice(1).toUpperCase()}
          maxLength={7}
          onBlur={(e) => {
            const s = e.currentTarget.value.trim().replace('#', '')
            if (/^[0-9a-f]{6}$/i.test(s)) set(`#${s}`)
            else e.currentTarget.value = value === 'none' ? tr('透明') : value.slice(1).toUpperCase()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
      </div>
    </div>
  )
}
export function Properties({
  doc,
  ids,
  commit,
  settings,
  set,
  editText,
  action,
  navigate,
  fitView,
}: {
  doc: Project
  ids: string[]
  commit: Edit
  settings: Settings
  set: (p: Partial<Settings>) => void
  editText: (id: string) => void
  action: (key: string) => void
  navigate: (x: number, y: number) => void
  fitView: () => void
}) {
  const ns = doc.nodes.filter((n) => ids.includes(n.id)),
    es = doc.edges.filter((e) => ids.includes(e.id))
  const n = ns[0],
    line = es[0],
    item = n ?? line
  function patch(p: Partial<Shape>) {
    commit({
      ...doc,
      nodes: doc.nodes.map((n) => (ids.includes(n.id) && (!n.locked || 'locked' in p) ? { ...n, ...p } : n)),
    })
  }
  function wire(p: Partial<Edge>) {
    commit({ ...doc, edges: doc.edges.map((e) => (ids.includes(e.id) ? { ...e, ...p } : e)) })
  }
  const both = (p: Partial<Pick<Shape, 'size' | 'font' | 'sw' | 'dash' | 'stroke' | 'text'>>) =>
    commit(applyFormat(doc, ids, p))
  const field = (k: 'x' | 'y' | 'w' | 'h') => (
    <Num
      label={k.toUpperCase()}
      value={n[k]}
      min={k === 'h' || k === 'w' ? 1 : -1e6}
      onChange={(v) => patch({ [k]: v })}
    />
  )
  const units = new Set(ns.map((s) => s.group ?? s.id)).size
  const grouped = units === 1 && ns.length > 1
  const canText = !n || (!isGlyph(n.kind) && n.kind !== 'image')
  const canFill = n && hasFill(n)
  const heading = !item
    ? tr('画布设置')
    : ids.length > 1
      ? tr('已选 {0} 项', ids.length)
      : n
        ? tr(labels[n.kind])
        : tr('连线')
  return (
    <>
      <div className="panel-heading">
        {heading}
        {n ? (
          <button
            type="button"
            title={n.locked ? tr('解锁') : tr('锁定')}
            className="tiny"
            onClick={() => patch({ locked: !n.locked })}
          >
            {n.locked ? <LockKeyhole /> : <LockKeyholeOpen />}
          </button>
        ) : (
          <SlidersHorizontal />
        )}
      </div>
      <div className="scroll panel-body" key={ids.join(',')}>
        {!item ? (
          <>
            <section>
              <h3>
                {tr('画布尺寸')} <small>px</small>
              </h3>
              <div className="pair">
                <Num
                  label="W"
                  value={doc.width}
                  min={100}
                  max={100000}
                  onChange={(width) => commit({ ...doc, width, autoExpand: false })}
                />
                <Num
                  label="H"
                  value={doc.height}
                  min={100}
                  max={100000}
                  onChange={(height) => commit({ ...doc, height, autoExpand: false })}
                />
              </div>
              <Toggle
                value={doc.autoExpand !== false}
                onChange={(autoExpand) => commit({ ...doc, autoExpand })}
              >
                {tr('自动扩展页面')}
              </Toggle>
              <Color
                label={tr('背景颜色')}
                value={doc.background}
                set={(background) => commit({ ...doc, background })}
              />
            </section>
            <section>
              <h3>{tr('辅助设置')}</h3>
              <Toggle value={settings.points} onChange={(points) => set({ points })}>
                {tr('显示点阵')}
              </Toggle>
              <Toggle value={settings.grid} onChange={(grid) => set({ grid })}>
                {tr('画布网格')}
              </Toggle>
              <Toggle value={settings.snap} onChange={(snap) => set({ snap })}>
                {tr('智能吸附')}
              </Toggle>
            </section>
            <section>
              <h3>{tr('论文栏宽')}</h3>
              <div className="seg">
                {[85, 178].map((w, i) => (
                  <button
                    type="button"
                    key={w}
                    className={settings.widthMM === w ? 'active' : ''}
                    onClick={() => set({ widthMM: w })}
                  >
                    {i ? tr('双栏') : tr('单栏')}
                  </button>
                ))}
                <button
                  type="button"
                  className={![85, 178].includes(settings.widthMM) ? 'active' : ''}
                  onClick={() => set({ widthMM: 150 })}
                >
                  {tr('自定义')}
                </button>
              </div>
              <Num
                label={tr('导出宽度')}
                min={10}
                max={600}
                value={settings.widthMM}
                onChange={(widthMM) => set({ widthMM })}
                suffix="mm"
              />
            </section>
            <section>
              <h3>
                {tr('导航器')}
                <button type="button" className="tiny" title={tr('适应画布')} onClick={fitView}>
                  <Scan />
                </button>
              </h3>
              <button
                type="button"
                className="mini"
                title={tr('点击定位并放大')}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect()
                  navigate((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
                }}
                style={{ aspectRatio: doc.width / doc.height }}
              >
                <Preview doc={doc} />
              </button>
            </section>
          </>
        ) : n?.locked ? (
          <section>
            <button type="button" className="secondary" onClick={() => patch({ locked: false })}>
              {tr('解锁图形')}
            </button>
          </section>
        ) : (
          <>
            {n && (
              <section>
                {ids.length === 1 && (
                  <>
                    <h3>{tr('位置与尺寸')}</h3>
                    <div className="pair">
                      {field('x')}
                      {field('y')}
                      {field('w')}
                      {field('h')}
                    </div>
                  </>
                )}
                {grouped && <span className="quiet">{tr('按住 Alt 单击可选中组内图形')}</span>}
              </section>
            )}
            {!n && line && (
              <section>
                <h3>{tr('连接方式')}</h3>
                <div className="seg">
                  {(['straight', 'elbow', 'curve'] as const).map((k, i) => (
                    <button
                      type="button"
                      key={k}
                      className={line.kind === k ? 'active' : ''}
                      onClick={() => wire({ kind: k, via: undefined })}
                    >
                      {[tr('直线'), tr('折线'), tr('曲线')][i]}
                    </button>
                  ))}
                </div>
                <select
                  aria-label={tr('箭头')}
                  value={line.arrow}
                  onChange={(e) => wire({ arrow: e.target.value as Edge['arrow'] })}
                >
                  <option value="none">{tr('无箭头')}</option>
                  <option value="end">{tr('单向箭头')}</option>
                  <option value="both">{tr('双向箭头')}</option>
                </select>
                {line.via?.length ? (
                  <button type="button" className="secondary" onClick={() => wire({ via: undefined })}>
                    {tr('重置路径')}
                  </button>
                ) : null}
              </section>
            )}
            {(canFill || !n || (isGlyph(n.kind) && n.kind !== 'landscape')) && (
              <section>
                <h3>{tr('外观')}</h3>
                {canFill && (
                  <Color label={tr('填充')} value={n.fill} set={(fill) => patch({ fill })} transparent />
                )}
                <Color
                  label={canFill ? tr('描边') : tr('颜色')}
                  value={item.stroke}
                  set={(stroke) => both({ stroke })}
                />
                {(canFill || !n) && (
                  <>
                    <div className="pair">
                      <Num
                        label={tr('线宽')}
                        min={0}
                        max={100}
                        step={0.5}
                        value={item.sw}
                        onChange={(sw) => both({ sw })}
                      />
                      <select
                        aria-label={tr('线型')}
                        value={item.dash ? '1' : '0'}
                        onChange={(e) => both({ dash: e.target.value === '1' })}
                      >
                        <option value="0">{tr('实线')}</option>
                        <option value="1">{tr('虚线')}</option>
                      </select>
                    </div>
                    {n && ['rect', 'round', 'frame'].includes(n.kind) && (
                      <Num
                        label={tr('圆角')}
                        min={0}
                        value={n.radius}
                        onChange={(radius) => patch({ radius })}
                      />
                    )}
                  </>
                )}
              </section>
            )}
            {canText && (
              <section>
                <h3>{n?.kind === 'math' ? tr('LaTeX 公式') : tr('文字')}</h3>
                {ids.length === 1 && (
                  <button type="button" className="secondary ellipsis" onClick={() => editText(item.id)}>
                    {item.text || tr('添加文字')}
                  </button>
                )}
                {n && (
                  <Color
                    label={tr('字色')}
                    value={n.ink}
                    set={(ink) => commit(applyFormat(doc, ids, { ink }))}
                  />
                )}
              </section>
            )}
            <section>
              {ns.length > 1 && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => action(grouped ? 'ungroup' : 'group')}
                >
                  {grouped ? tr('取消组合') : tr('组合图形')}
                </button>
              )}
              <div className="row">
                {[ArrowUpToLine, ArrowDownToLine, Copy, Trash2].map((Icon, i) => (
                  <button
                    type="button"
                    className="tiny"
                    disabled={!n && i < 2}
                    key={Icon.displayName}
                    title={[tr('置于顶层'), tr('置于底层'), tr('创建副本'), tr('删除')][i]}
                    onClick={() => action(['front', 'back', 'duplicate', 'delete'][i])}
                  >
                    <Icon />
                  </button>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </>
  )
}
