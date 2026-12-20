import { tr, language, type Message } from './i18n'
import type { ReactNode } from 'react'
import {
  AlignStartVertical,
  AlignEndVertical,
  AlignCenterVertical,
  AlignStartHorizontal,
  AlignEndHorizontal,
  AlignCenterHorizontal,
  AlignHorizontalSpaceAround,
  AlignVerticalSpaceAround,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  AlignLeft,
  TextAlignCenter,
  AlignRight,
  SquareTextAlignTopCenter,
  SquareTextAlignMiddleCenter,
  SquareTextAlignBottomCenter,
  MousePointer2,
  Hand,
  Type,
  ImagePlus,
  Sigma,
  MoveUpRight,
  CornerRightDown,
  Spline,
  ArrowUpToLine,
  ArrowDownToLine,
  Group,
  Ungroup,
  Copy,
  Scissors,
  ClipboardPaste,
  CopyPlus,
  LayoutTemplate,
  ListCollapse,
  type LucideIcon,
} from 'lucide-react'
import { ColorPicker } from './ColorPicker'
import { ShapeArt } from './art'
import { applyFormat, hasFill, hasStroke, hasText, type Format } from './format'
import { alignNodes, aligns, clamp, fonts, fontNames, node, labels, type Project, type Kind } from './model'
import type { Mode, Edit, Tool } from './editor'
import type { Route } from './routing'
import './ribbon.css'

export const tabs = ['开始', '插入', '排列'] as const
export type Tab = (typeof tabs)[number]
type Props = {
  tab: Tab
  doc: Project
  ids: string[]
  mode: Mode
  setMode: (mode: Mode) => void
  commit: Edit
  action: (key: string) => void
  disabled: (key: string) => boolean
  defaults: Format
  setDefaults: (style: Format) => void
  insertImage: () => void
}
const alignIcons = [
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignVerticalSpaceAround,
]
const alignLabels: Message[] = [
  '左对齐',
  '水平居中',
  '右对齐',
  '水平分布',
  '顶对齐',
  '垂直居中',
  '底对齐',
  '垂直分布',
]
const order = [0, 1, 2, 6, 3, 4, 5, 7]
const routes: [Route, Message, LucideIcon][] = [
  ['straight', '直线箭头', MoveUpRight],
  ['elbow', '折线箭头', CornerRightDown],
  ['curve', '曲线箭头', Spline],
]
const styles: [Message, string, string, string][] = [
  ['蓝色', '#e2efff', '#527dc6', '#24456d'],
  ['青绿', '#d9f5ed', '#279e86', '#10564b'],
  ['浅紫', '#f1e9ff', '#9368d0', '#572890'],
  ['杏色', '#fff0d5', '#db9538', '#844c10'],
  ['粉色', '#ffe6ed', '#da758c', '#802844'],
  ['灰色', '#f0f3f6', '#8494a5', '#2b384b'],
]
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="r-group">
      <div className="r-content">{children}</div>
      <span className="r-name">{title}</span>
    </div>
  )
}
function Command({
  icon: Icon,
  name,
  run,
  active,
  disabled,
  large,
  tip,
}: {
  icon: LucideIcon
  name: string
  run: () => void
  active?: boolean
  disabled?: boolean
  large?: boolean
  tip?: string
}) {
  return (
    <button
      type="button"
      className={large ? 'r-command' : 'r-icon'}
      title={tip || name}
      aria-label={name}
      aria-pressed={active}
      disabled={disabled}
      onClick={run}
    >
      <Icon />
      {large && name}
    </button>
  )
}
export function Ribbon({
  tab,
  doc,
  ids,
  mode,
  setMode,
  commit,
  action,
  disabled,
  defaults,
  setDefaults,
  insertImage,
}: Props) {
  const shapes = doc.nodes.filter((s) => ids.includes(s.id) && !s.locked)
  const edges = doc.edges.filter((e) => ids.includes(e.id))
  const units = new Set(shapes.map((s) => s.group || s.id)).size
  const empty = ids.length === 0
  const text = shapes.find(hasText) ?? edges[0]
  const math = shapes.find((s) => s.kind === 'math')
  const style = text ?? math
  const target = shapes.find(hasFill)
  const outline = shapes.find(hasStroke) ?? edges[0]
  const noText = !empty && !text
  const noAlign = !empty && !shapes.some(hasText)
  const noFill = !empty && !target
  const noLine = !empty && !outline
  const currentFont = style?.font ?? defaults.font ?? fonts[0]
  const currentSize = style?.size ?? defaults.size ?? 24
  const align = (text && 'align' in text ? text.align : defaults.align) ?? 'center'
  const valign = (text && 'valign' in text ? text.valign : defaults.valign) ?? 'middle'
  function format(p: Format) {
    if (empty) setDefaults({ ...defaults, ...p })
    else commit(applyFormat(doc, ids, p))
  }
  function tool(k: Tool, icon: LucideIcon, name: string, tip?: string) {
    return (
      <Command
        icon={icon}
        large
        name={name}
        tip={tip}
        active={mode.tool === k}
        run={() => setMode({ ...mode, tool: k })}
      />
    )
  }
  function tools() {
    return (
      <Section title={tr('工具')}>
        {tool('select', MousePointer2, tr('选择'), tr('选择  V'))}
        {tool('hand', Hand, tr('平移'), tr('平移  H'))}
        {tool('text', Type, tr('文本'), tr('文本  T'))}
      </Section>
    )
  }
  const lines = (
    <Section title={tr('连接线')}>
      {routes.map(([line, label, icon]) => (
        <Command
          key={line}
          icon={icon}
          name={tr(({ straight: '直线', elbow: '折线', curve: '曲线' } as const)[line])}
          large
          tip={tr('{0} · 拖动连接图形', tr(label))}
          active={mode.tool === 'link' && mode.line === line}
          run={() => setMode({ tool: 'link', line })}
        />
      ))}
    </Section>
  )
  const insert = (
    <Section title={tr('插入')}>
      <Command icon={ImagePlus} large name={tr('图片')} tip={tr('插入本地图片')} run={insertImage} />
      {tool('math', Sigma, tr('公式'), tr('插入 LaTeX 公式  F'))}
    </Section>
  )
  const alignment = (
    <Section title={units === 1 ? tr('相对画布对齐') : tr('对齐与分布')}>
      <div className="r-matrix">
        {alignIcons.map((icon, i) => (
          <Command
            key={alignLabels[i]}
            icon={icon}
            name={tr(alignLabels[i])}
            disabled={!units || (i % 4 === 3 && units < 3)}
            run={() => commit(alignNodes(doc, ids, aligns[order[i]]))}
          />
        ))}
      </div>
    </Section>
  )
  function command(key: string, icon: LucideIcon, name: string) {
    return <Command large icon={icon} name={name} disabled={disabled(key)} run={() => action(key)} />
  }
  function gallery(title: string, kinds: Kind[]) {
    return (
      <Section title={title}>
        <div className="r-gallery">
          {kinds.map((k) => {
            const n = node(k, { fill: '#f1f6fc', stroke: '#445d76', sw: 4 })
            return (
              <button
                key={k}
                type="button"
                title={tr('绘制{0}', tr(labels[k]))}
                aria-pressed={mode.tool === k}
                onClick={() => setMode({ ...mode, tool: k })}
              >
                <svg width="32" height="23" aria-hidden="true" viewBox={`-5 -5 ${n.w + 10} ${n.h + 10}`}>
                  <ShapeArt n={n} />
                </svg>
              </button>
            )
          })}
        </div>
      </Section>
    )
  }
  const lineHeight = style?.lineHeight ?? (empty ? defaults.lineHeight : undefined) ?? 1.18
  const sw = outline?.sw ?? defaults.sw ?? 2
  const dash = outline?.dash ?? defaults.dash ?? false
  return (
    <div className="ribbon" role="toolbar" aria-label={tr('{0}功能区', tr(tab))}>
      {tab === '开始' ? (
        <>
          {tools()}
          {lines}
          <Section title={tr('字体')}>
            <div className="r-stack">
              <div className="r-row">
                <select
                  className="r-font"
                  aria-label={tr('字体')}
                  disabled={noText}
                  value={currentFont}
                  onChange={(e) => format({ font: e.target.value })}
                >
                  {[...new Set([...fonts, currentFont])].map((f) => (
                    <option key={f} value={f} style={{ fontFamily: f }}>
                      {language === 'en' ? f : fontNames[f] || f}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  className="r-size"
                  aria-label={tr('字号')}
                  title={tr('字号 (px)')}
                  min={1}
                  max={500}
                  key={currentSize}
                  disabled={noText && !math}
                  defaultValue={currentSize}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                  }}
                  onBlur={(e) => {
                    const el = e.currentTarget
                    const size = Number.isFinite(el.valueAsNumber)
                      ? clamp(el.valueAsNumber, 1, 500)
                      : currentSize
                    el.value = String(size)
                    if (size !== currentSize) format({ size })
                  }}
                />
              </div>
              <div className="r-row spaced">
                {(
                  [
                    ['bold', tr('加粗'), Bold],
                    ['italic', tr('斜体'), Italic],
                    ['underline', tr('下划线'), Underline],
                    ['strike', tr('删除线'), Strikethrough],
                  ] as const
                ).map(([k, name, icon]) => {
                  const active = !!(text ? text[k] : defaults[k])
                  return (
                    <Command
                      key={k}
                      name={name}
                      icon={icon}
                      active={active}
                      disabled={noText}
                      run={() => format({ [k]: !active })}
                    />
                  )
                })}
                <i className="divider" />
                <ColorPicker
                  compact
                  label={tr('字色')}
                  disabled={noText && !math}
                  value={style?.ink ?? style?.stroke ?? defaults.ink ?? '#18243a'}
                  set={(ink) => format({ ink })}
                />
              </div>
            </div>
          </Section>
          <Section title={tr('段落')}>
            <div className="r-stack">
              <div className="r-row">
                {[AlignLeft, TextAlignCenter, AlignRight].map((icon, i) => {
                  const a = (['left', 'center', 'right'] as const)[i]
                  return (
                    <Command
                      key={a}
                      name={[tr('文本左对齐'), tr('文本居中'), tr('文本右对齐')][i]}
                      icon={icon}
                      disabled={noAlign}
                      active={align === a}
                      run={() => format({ align: a })}
                    />
                  )
                })}
              </div>
              <div className="r-row">
                {[SquareTextAlignTopCenter, SquareTextAlignMiddleCenter, SquareTextAlignBottomCenter].map(
                  (icon, i) => {
                    const a = (['top', 'middle', 'bottom'] as const)[i]
                    return (
                      <Command
                        key={a}
                        name={[tr('文本靠上'), tr('文本垂直居中'), tr('文本靠下')][i]}
                        icon={icon}
                        disabled={noAlign}
                        active={valign === a}
                        run={() => format({ valign: a })}
                      />
                    )
                  },
                )}
              </div>
            </div>
            <label className="r-spacing" title={tr('行距')}>
              <ListCollapse />
              <select
                aria-label={tr('行距')}
                value={lineHeight}
                disabled={noText}
                onChange={(e) => format({ lineHeight: Number(e.target.value) })}
              >
                {[...new Set([1, 1.18, 1.25, 1.5, 1.75, 2, 2.5, 3, lineHeight])].map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </label>
          </Section>
          <Section title={tr('形状样式')}>
            <div className="r-stack">
              <div className="r-row">
                <ColorPicker
                  label={tr('填充')}
                  transparent
                  value={target?.fill ?? defaults.fill ?? '#e2efff'}
                  disabled={noFill}
                  set={(fill) => format({ fill })}
                />
                <ColorPicker
                  label={tr('描边')}
                  value={outline?.stroke ?? defaults.stroke ?? '#527dc6'}
                  disabled={noLine}
                  set={(stroke) => format({ stroke })}
                />
              </div>
              <div className="r-row">
                <select
                  aria-label={tr('描边宽度')}
                  title={tr('描边宽度')}
                  disabled={noLine}
                  value={sw}
                  onChange={(e) => format({ sw: Number(e.target.value) })}
                >
                  {[...new Set([0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 6, 8, 10, sw])]
                    .sort((a, b) => a - b)
                    .map((v) => (
                      <option key={v} value={v}>
                        {v ? `${v} px` : tr('无描边')}
                      </option>
                    ))}
                </select>
                <select
                  aria-label={tr('描边类型')}
                  disabled={noLine}
                  value={dash ? '1' : '0'}
                  onChange={(e) => format({ dash: e.target.value === '1' })}
                >
                  <option value="0">{tr('实线')}</option>
                  <option value="1">{tr('虚线')}</option>
                </select>
              </div>
            </div>
          </Section>
          <Section title={tr('快速样式')}>
            <div className="r-styles">
              {styles.map(([name, fill, stroke, ink]) => (
                <button
                  type="button"
                  key={name}
                  disabled={noFill}
                  title={tr('{0}样式', tr(name))}
                  style={{ background: fill, borderColor: stroke, color: ink }}
                  onClick={() => format({ fill, stroke, ink })}
                >
                  Aa
                </button>
              ))}
            </div>
          </Section>
          {alignment}
          {insert}
        </>
      ) : tab === '插入' ? (
        <>
          {tools()}
          {insert}
          {gallery(tr('常用形状'), [
            'rect',
            'round',
            'ellipse',
            'diamond',
            'triangle',
            'parallel',
            'cylinder',
            'frame',
          ])}
          {gallery(tr('多边形'), [
            'pentagon',
            'hex',
            'heptagon',
            'octagon',
            'decagon',
            'trapezoid',
            'star',
            'star8',
          ])}
          {gallery(tr('块箭头'), [
            'arrow',
            'double',
            'upArrow',
            'bentRight',
            'curveRight',
            'arcRight',
            'uTurn',
            'circularArrow',
          ])}
          {lines}
          {gallery(tr('标注'), ['callout', 'ovalCallout', 'note', 'bracket'])}
          {command('templates', LayoutTemplate, tr('选择模板'))}
        </>
      ) : (
        <>
          {tools()}
          <Section title={tr('剪贴板')}>
            {command('paste', ClipboardPaste, tr('粘贴'))}
            {command('cut', Scissors, tr('剪切'))}
            {command('copy', Copy, tr('复制'))}
            {command('duplicate', CopyPlus, tr('副本'))}
          </Section>
          {alignment}
          <Section title={tr('组合')}>
            {command('group', Group, tr('组合'))}
            {command('ungroup', Ungroup, tr('取消组合'))}
          </Section>
          <Section title={tr('层次')}>
            {command('front', ArrowUpToLine, tr('置于顶层'))}
            {command('back', ArrowDownToLine, tr('置于底层'))}
          </Section>
        </>
      )}
    </div>
  )
}
