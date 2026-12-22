import { hasText } from './format'
import type { Project } from './model'
import { readFlow, shapes } from './diagramParser'
import { layoutFlow } from './diagramLayout'

export const exampleDiagram = `flowchart LR
  I["Image"] --> V("Vision encoder")
  T["Text"] --> L("Text encoder")
  V --> F{{"Fusion"}}
  L --> F
  F --> P(["Prediction"])
  classDef visual fill:#eaf3ff,stroke:#5685cc,color:#214878
  classDef language fill:#f2eeff,stroke:#9373c9,color:#56368a
  class I,V visual
  class T,L language`

export function parseDiagram(text: string): Project {
  return layoutFlow(readFlow(text))
}

// 使用 Mermaid 字符实体转义语法分隔符，避免标签里的引号或换行变成新语句。
function quote(text: string) {
  const escaped = text.replace(/[#&"\\<>|]/g, (char) => `#${char.charCodeAt(0)};`)
  return `"${escaped.replace(/\r\n?|\n/g, '<br/>')}"`
}

export function toDiagram(doc: Project, ids: string[]): string {
  const selected = new Set(ids)
  const keys = new Map<string, string>()
  const rows: string[] = []
  // 单独构造可见结构，避免序列化工程、嵌入图片或透出内部 ID、公式源码和文件名。
  for (const n of doc.nodes) {
    if (!selected.has(n.id) || !hasText(n)) continue
    const key = `N${keys.size + 1}`
    const [, open, close] = shapes.find(([kind]) => kind === n.kind) ?? ['rect', '[', ']']
    keys.set(n.id, key)
    rows.push(`  ${key}${open}${quote(n.text)}${close}`)
  }
  if (!rows.length) return ''
  for (const e of doc.edges) {
    if (!('id' in e.start) || !('id' in e.end)) continue
    const a = keys.get(e.start.id)
    const b = keys.get(e.end.id)
    if (!a || !b) continue
    const arrow = e.arrow === 'none' ? (e.dash ? '-.-' : '---') : e.dash ? '-.->' : '-->'
    const label = e.text ? `|${quote(e.text)}|` : ''
    rows.push(`  ${a} ${e.arrow === 'both' ? '<' : ''}${arrow}${label} ${b}`)
  }
  return ['flowchart LR', ...rows].join('\n')
}
