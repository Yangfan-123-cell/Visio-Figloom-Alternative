import assert from 'node:assert/strict'
import test from 'node:test'
import { diagramPrompt, exampleDiagram, parseDiagram, toDiagram } from '../src/diagram.ts'
import { blank, edge, move, node, pathOf, type Project } from '../src/model.ts'
import { parseProject } from '../src/parse.ts'

function checkGeometry(doc: Project) {
  const boxes = new Map(doc.nodes.map((n) => [n.id, n]))
  for (const [i, a] of doc.nodes.entries()) {
    assert.ok(a.x > 0 && a.y > 0 && a.x + a.w < doc.width && a.y + a.h < doc.height)
    for (const b of doc.nodes.slice(i + 1)) {
      assert.ok(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y)
    }
  }
  for (const e of doc.edges) {
    assert.ok('id' in e.start && 'id' in e.end)
    const path = pathOf(boxes, e)
    assert.doesNotMatch(path.d, /NaN|Infinity/)
    for (const p of [path.label, ...(e.via ?? [])]) {
      assert.ok(p.x > 0 && p.y > 0 && p.x < doc.width && p.y < doc.height)
      assert.ok(doc.nodes.every((n) => p.x < n.x || p.x > n.x + n.w || p.y < n.y || p.y > n.y + n.h))
    }
  }
  const saved = JSON.stringify(doc)
  assert.deepEqual(parseProject(saved), JSON.parse(saved))
}

test('双分支模板生成原生图元，保存重开后端点仍能随模块移动', () => {
  const doc = parseDiagram(exampleDiagram)
  assert.equal(doc.nodes.length, 6)
  assert.equal(doc.edges.length, 5)
  const [image, vision, text, language, fusion, prediction] = doc.nodes
  assert.equal(image.y, vision.y)
  assert.equal(text.y, language.y)
  assert.ok(image.y < fusion.y && fusion.y < text.y)
  assert.equal(fusion.y, prediction.y)
  assert.equal(vision.fill, '#eaf3ff')
  assert.equal(language.stroke, '#9373c9')
  assert.equal(fusion.kind, 'hex')
  assert.equal(prediction.kind, 'terminator')
  checkGeometry(doc)
  const after = move(parseProject(JSON.stringify(doc)), [image.id], -10, 24)
  const path = pathOf(new Map(after.nodes.map((n) => [n.id, n])), after.edges[0])
  assert.deepEqual(path.start, { x: image.x + image.w - 10, y: image.y + image.h / 2 + 24 })
  assert.notEqual(parseDiagram(exampleDiagram).nodes[0].id, image.id)
})

test('完整聊天回复可包含中文、引号、换行、实体、标签和样式', () => {
  const text = [
    '模型生成的图',
    '```mermaid',
    '%% 中文注释',
    'graph TD; 入口[/"图像 (H × W)"/] -->|"x | y"| B:::green',
    'B[("双引号 #quot;样本#quot;<br>更多数据")]',
    'B -- 分支 --> G{{"选择',
    '阶段"}} -. 反馈 .-> 入口',
    'classDef green fill:#eef,stroke:#158,color:#124,stroke-width:2.5px',
    'style 入口 fill:none,stroke-dasharray:5 5',
    '```',
    '以上是结果。',
  ].join('\r\n')
  const doc = parseDiagram(text)
  const [a, b, c] = doc.nodes
  assert.deepEqual([a.kind, b.kind, c.kind], ['parallel', 'cylinder', 'hex'])
  assert.equal(a.fill, 'none')
  assert.equal(a.dash, true)
  assert.equal(b.text, '双引号 "样本"\n更多数据')
  assert.equal(b.ink, '#112244')
  assert.equal(b.sw, 2.5)
  assert.equal(c.text, '选择\n阶段')
  assert.deepEqual(
    doc.edges.map((e) => e.text),
    ['x | y', '分支', '反馈'],
  )
  assert.equal(doc.edges[2].dash, true)
  checkGeometry(doc)
})

test('图层排序兼容五种方向、分叉合流、跨层残差、反馈及自环', () => {
  for (const dir of ['LR', 'RL', 'TB', 'TD', 'BT']) {
    const doc = parseDiagram(
      [
        `flowchart ${dir}`,
        'A(Input) --> B[[Encoder]] & C{Gate} --> D((+)) ==> E(["Output"])',
        'A -.->|residual| D',
        'E -->|update| B',
        'D -.-> D',
        'E <--> F[(Storage)]',
        'F --- G',
      ].join('\n'),
    )
    assert.equal(doc.edges.length, 10)
    assert.equal(doc.edges[5].dash, true)
    assert.ok(doc.edges[6].via?.length)
    assert.ok(doc.edges[7].via?.length)
    assert.equal(doc.edges[8].arrow, 'both')
    assert.equal(doc.edges[9].arrow, 'none')
    const [a, b] = doc.nodes
    const key = dir === 'LR' || dir === 'RL' ? 'x' : 'y'
    assert.equal(a[key] < b[key], dir !== 'RL' && dir !== 'BT')
    checkGeometry(doc)
  }
})

test('2×2 全连接分支为相交的原生连线分别留出标签位置', () => {
  for (const dir of ['LR', 'RL', 'TB', 'BT']) {
    const doc = parseDiagram(
      [`flowchart ${dir}`, 'A -->|AC| C', 'A -->|AD| D', 'B -->|BC| C', 'B -->|BD| D'].join('\n'),
    )
    checkGeometry(doc)
    const boxes = new Map(doc.nodes.map((n) => [n.id, n]))
    const cross = dir === 'LR' || dir === 'RL' ? 'y' : 'x'
    const positions = doc.edges.map((e) => pathOf(boxes, e).label[cross])
    for (let i = 1; i < positions.length; i++) assert.ok(positions[i] - positions[i - 1] >= 32)
    assert.deepEqual(
      doc.edges.map((e) => e.text),
      ['AC', 'AD', 'BC', 'BD'],
    )
  }
})

test('只提供选区的可见结构，排除外部节点、隐藏文本、图片和工程信息，标签不注入语句', () => {
  const text = 'x"] --> Evil[|<br/> #quot; \\n\n下一行'
  const a = node('round', { text }),
    b = node('circle', { text: 'Target' })
  const image = node('image', { src: 'data:image/png;base64,secret', text: 'secret' })
  const formula = node('math', { text: 'secret' }),
    glyph = node('maps', { text: 'secret' })
  const c = node('rect', { text: 'secret' })
  const n = [a, b, image, formula, glyph]
  const doc = {
    ...blank(),
    name: 'secret',
    nodes: [...n, c],
    edges: [
      edge(
        { id: a.id, side: 'right' },
        { id: b.id, side: 'left' },
        { arrow: 'both', text: 'A|B', dash: true },
      ),
      edge({ id: a.id, side: 'top' }, { id: c.id, side: 'bottom' }, { text: 'secret' }),
    ],
  }
  assert.equal(toDiagram(doc, []), '')
  assert.equal(toDiagram(doc, [image.id, glyph.id]), '')
  const flow = toDiagram(
    doc,
    n.map((x) => x.id),
  )
  assert.doesNotMatch(flow, /secret|base64/)
  assert.equal(flow.includes(a.id), false)
  assert.equal(flow.split('\n').length, 4)
  const back = parseDiagram(flow)
  assert.deepEqual(
    back.nodes.map((x) => x.text),
    [text, 'Target'],
  )
  assert.equal(back.edges[0].text, 'A|B')
  assert.equal(back.edges[0].arrow, 'both')
  assert.equal(back.edges[0].dash, true)
  const prompt = diagramPrompt(flow)
  assert.ok(prompt.includes(flow))
  assert.match(prompt, /不调用工具/)
})

test('错误行号定位到原始回答，拒绝活动内容、外部样式、非法颜色和超出限制的图', () => {
  const start = '绘图结果\n```mermaid\nflowchart LR\nA-->B\n'
  for (const line of [
    'X["<script>alert(1)</script>"]',
    'classDef bad fill:url(https://example.org)',
    'style A stroke:#abcd',
    'style A stroke-width:1000px',
    'style C fill:#fff',
    'click A "https://example.org"',
    '%%{init: {}}%%',
    'A--> B:::unknown',
    'A -->',
    'A["unclosed]',
    'A -->|bad B',
    'subgraph blocked',
    'A --> B; A -->',
  ])
    assert.throws(() => parseDiagram([start + line, '```'].join('\n')), /第 5 行/, line)
  assert.throws(() => parseDiagram('text'.repeat(9000)), /32768/)
  assert.throws(
    () => parseDiagram(['flowchart LR', ...Array.from({ length: 65 }, (_, i) => String(i))].join('\n')),
    /64/,
  )
  const list = Array.from({ length: 12 }, (_, i) => String(i)).join('&')
  assert.throws(() => parseDiagram(['flowchart LR', `${list}-->${list}`].join('\n')), /128/)
  assert.throws(() => parseDiagram(`flowchart LR\nA["${'a'.repeat(257)}"]`), /256/)
})
