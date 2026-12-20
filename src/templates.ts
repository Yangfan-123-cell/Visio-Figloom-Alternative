import { blank, edge, node, type Project, type Shape, type Kind, type Edge } from './model.ts'
import type { Side } from './routing.ts'

// 模板仅由普通图元和真实连接组成，和用户工程使用相同的数据格式。
function builder(name: string, width = 1120, height = 600) {
  const doc = { ...blank(), name, width, height }
  function add(
    id: string,
    kind: Kind,
    x: number,
    y: number,
    w: number,
    h: number,
    opts: Partial<Shape> = {},
  ) {
    doc.nodes.push(node(kind, { id, x, y, w, h, ...opts }))
  }
  function text(
    id: string,
    x: number,
    y: number,
    w: number,
    label: string,
    size = 26,
    opts: Partial<Shape> = {},
  ) {
    add(id, 'text', x, y, w, size * 1.3, { text: label, size, ...opts })
  }
  function link(a: string, b: string, from: Side = 'right', to: Side = 'left', options: Partial<Edge> = {}) {
    doc.edges.push(edge({ id: a, side: from }, { id: b, side: to }, { id: `link-${a}-${b}`, ...options }))
  }
  return { doc, add, text, link }
}
export function multimodal(): Project {
  const { doc, add, text, link } = builder('Multimodal Framework')
  add('photo', 'landscape', 34, 94, 150, 114)
  text('photo-title', 17, 220, 184, 'Input Image', 26, { bold: true })
  add('caption', 'round', 34, 347, 150, 110, {
    fill: '#f8fafc',
    stroke: '#91a0b6',
    text: '“A lake below\nsnowy peaks.”',
    size: 23,
    italic: true,
  })
  text('caption-title', 14, 469, 190, 'Input Text', 26, { bold: true })
  // 编码器与融合模块可整体移动，Alt 单击可编辑其中一层。
  function groupFrom(index: number, id: string) {
    for (const n of doc.nodes.slice(index)) n.group = id
  }
  for (const vision of [true, false]) {
    const first = doc.nodes.length
    const y = vision ? 151 : 402,
      id = vision ? 'vision' : 'language',
      stroke = vision ? '#578ed9' : '#9470cb',
      ink = vision ? '#254e86' : '#623f92'
    add(id, 'frame', 244, y - 99, 282, 198, {
      fill: vision ? '#eff6ff' : '#f6f1ff',
      radius: 18,
      stroke,
      dash: true,
      sw: 2.4,
    })
    text(`${id}-title`, 256, y - 82, 224, vision ? 'Vision Encoder' : 'Text Encoder', 27, { bold: true, ink })
    add(`${id}-frozen`, 'snow', 477, y - 81, 30, 30, { stroke: '#368bd8' })
    if (vision) add('patches', 'maps', 264, y - 25, 92, 88, { stroke: '#407dce' })
    else add('words', 'tokens', 258, y - 8, 105, 55)
    add(`${id}-net`, 'network', 405, y - 25, 99, 88, { stroke: vision ? '#3a78ce' : '#8756c8' })
    link(vision ? 'patches' : 'words', `${id}-net`, 'right', 'left', { kind: 'straight', sw: 2.2 })
    groupFrom(first, `${id}-block`)
    link(vision ? 'photo' : 'caption', id)
    add(`${id}-features`, 'vector', 592, y - 65, 41, 130, { stroke: vision ? '#2774d4' : '#8043c4' })
    add(`${id}-symbol`, 'math', 560, y + 77, 105, 38, {
      text: vision ? '\\mathbf{z}_v' : '\\mathbf{z}_t',
      size: 29,
    })
    link(id, `${id}-features`)
  }
  const fusionFirst = doc.nodes.length
  add('fusion', 'frame', 731, 128, 190, 297, {
    fill: '#fff4e7',
    stroke: '#e29745',
    dash: false,
    sw: 2.5,
    radius: 18,
  })
  add('train', 'flame', 807, 146, 38, 39)
  add('fusion-title', 'text', 732, 194, 188, 67, {
    text: 'Cross-modal\nFusion',
    bold: true,
    size: 27,
    ink: '#834817',
  })
  add('attention', 'matrix', 779, 282, 94, 94, { stroke: '#e6842f' })
  text('attention-label', 736, 381, 180, 'Attention', 23, { italic: true, ink: '#824816' })
  groupFrom(fusionFirst, 'fusion-block')
  link('vision-features', 'fusion', 'right', 'top', {
    via: [
      { x: 680, y: 151 },
      { x: 680, y: 85 },
      { x: 826, y: 85 },
    ],
  })
  link('language-features', 'fusion', 'right', 'bottom', {
    via: [
      { x: 680, y: 402 },
      { x: 680, y: 468 },
      { x: 826, y: 468 },
    ],
  })
  add('prediction', 'bars', 985, 225, 106, 103, { stroke: '#0e9887' })
  text('prediction-label', 954, 346, 164, 'Prediction', 25, { bold: true })
  link('fusion', 'prediction')
  add('legend-ice', 'snow', 296, 537, 30, 30, { stroke: '#368bd8' })
  text('legend-frozen', 337, 536, 117, 'Frozen', 24, { align: 'left' })
  add('legend-fire', 'flame', 445, 536, 29, 31)
  text('legend-trainable', 484, 536, 127, 'Trainable', 24, { align: 'left' })
  doc.edges.push(edge({ x: 632, y: 552 }, { x: 683, y: 552 }, { kind: 'straight', id: 'flow' }))
  text('legend-flow', 693, 536, 145, 'Data flow', 24, { align: 'left' })

  return doc
}
export function memory(): Project {
  const { doc, add, link, text } = builder('Agent Memory', 1120, 440)
  const block = (id: string, x: number, y: number, label: string, fill: string, stroke: string) =>
    add(id, 'round', x, y, 206, 86, { fill, stroke, text: label, bold: true, size: 28 })
  block('obs', 43, 310, 'Observation', '#edf5ff', '#527dc6')
  block('context', 333, 310, 'Context', '#f3edff', '#926acc')
  block('agent', 599, 310, 'LLM Agent', '#e4f8f3', '#249884')
  block('act', 874, 310, 'Action', '#fff1dd', '#d58444')
  add('store', 'database', 506, 82, 104, 116, { stroke: '#657ccc' })
  text('label', 412, 30, 296, 'Episodic Memory', 26, { bold: true })
  link('obs', 'context')
  link('context', 'agent')
  link('agent', 'act')
  link('agent', 'store', 'top', 'right', { text: 'Write', dash: true, stroke: '#248a7e', size: 24 })
  link('store', 'context', 'left', 'top', { text: 'Retrieve', stroke: '#7657ae', size: 24 })
  return doc
}
export function residual(): Project {
  const { doc, add, link, text } = builder('Residual Block', 1100, 300)
  add('x', 'maps', 37, 110, 114, 109)
  text('xl', 40, 240, 110, 'Input')
  add('conv', 'round', 229, 122, 160, 85, { text: 'Conv 3 × 3', bold: true })
  add('relu', 'round', 445, 122, 138, 85, { text: 'ReLU', fill: '#fff1da', stroke: '#e79e44', bold: true })
  add('conv2', 'round', 639, 122, 160, 85, { text: 'Conv 3 × 3', bold: true })
  add('sum', 'plus', 846, 138, 53, 53)
  add('y', 'maps', 949, 110, 114, 109, { stroke: '#249884' })
  text('yl', 947, 240, 120, 'Output')
  link('x', 'conv')
  link('conv', 'relu')
  link('relu', 'conv2')
  link('conv2', 'sum')
  link('sum', 'y')
  link('x', 'sum', 'top', 'top', { text: 'Identity', size: 26 })
  return doc
}
export const templates = [multimodal, memory, residual, blank]
