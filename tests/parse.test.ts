import assert from 'node:assert/strict'
import test from 'node:test'
import { blank, edge, node } from '../src/model.ts'
import { parseProject } from '../src/parse.ts'
import { templates } from '../src/templates.ts'

const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const box = { id: 'block', kind: 'rect', x: -12, y: 40.25 } as const
const connector = { id: 'link', start: { id: 'block', side: 'right' }, end: { x: 100, y: 75 } }
const project = { ...blank(), nodes: [box], edges: [connector] }

test('所有模板、位图、自定义字体、分组及锁定状态均可无损读回', () => {
  const custom = {
    ...blank(),
    nodes: [
      node('image', { src: png, locked: true, group: 'a' }),
      node('frame', { font: '思源宋体 CN', group: 'a' }),
    ],
    edges: [edge({ x: 30, y: 10 }, { x: 70, y: 35 }, { font: 'Noto Serif CJK SC' })],
  }
  for (const doc of [custom, ...templates.map((make) => make())]) {
    assert.deepEqual(parseProject(JSON.stringify(doc)), doc)
  }
})

test('脚本生成的最小节点和边使用编辑器默认值', () => {
  const actual = parseProject(JSON.stringify(project))
  assert.deepEqual(actual.nodes[0], node('rect', box))
  assert.deepEqual(actual.edges[0], edge({ id: 'block', side: 'right' }, connector.end, { id: connector.id }))
})

test('拒绝损坏文件、未知版本、重复 ID 和越界画布', () => {
  assert.throws(() => parseProject('{'), /JSON/)
  for (const doc of [
    null,
    [],
    {},
    { ...project, version: 2 },
    { ...project, edges: null },
    { ...project, width: 99 },
    { ...project, height: 100001 },
    { ...project, autoExpand: 'true' },
    { ...project, background: 'url(https://example.com)' },
    { ...project, nodes: [box, box] },
    { ...project, edges: [{ ...connector, id: box.id }] },
  ])
    assert.throws(() => parseProject(JSON.stringify(doc)))
})

test('拒绝非法样式、非有限坐标及非内嵌位图', () => {
  for (const fields of [
    { id: '' },
    { kind: 'constructor' },
    { kind: 'alien' },
    { x: undefined },
    { y: null },
    { w: 0 },
    { h: -1 },
    { text: 4 },
    { size: -2 },
    { group: false },
    { bold: 'true' },
    { locked: 1 },
    { align: 'none' },
    { sw: -2 },
    { radius: -1 },
    { fill: '#abc' },
    { ink: 'none' },
    { stroke: 'url(#a)' },
    { font: 'x; color: red' },
    { src: 'https://example.com/p.png' },
    { kind: 'image' },
    { kind: 'image', src: 'data:image/png;base64,PHN2Zy8+' },
    { kind: 'image', src: 'data:image/svg+xml;base64,PHN2Zy8+' },
    { kind: 'image', src: 'javascript:alert(1)' },
  ]) {
    const doc = { ...project, edges: [], nodes: [{ ...box, ...fields }] }
    assert.throws(() => parseProject(JSON.stringify(doc)), JSON.stringify(fields))
  }
  assert.throws(() => parseProject(JSON.stringify(project).replace('-12', '1e999')))
})

test('连线必须引用已有节点和连接点，折点必须有效', () => {
  for (const fields of [
    { start: { id: 'lost', side: 'left' } },
    { start: { id: box.id, side: 'up' } },
    { end: null },
    { end: { x: 1 } },
    { kind: 'wave' },
    { arrow: 'unknown' },
    { via: {} },
    { via: [{ x: true, y: 10 }] },
    { stroke: 'red' },
  ]) {
    assert.throws(() => parseProject(JSON.stringify({ ...project, edges: [{ ...connector, ...fields }] })))
  }
})
