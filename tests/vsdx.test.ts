import assert from 'node:assert/strict'
import test from 'node:test'
import { strFromU8, unzipSync } from 'fflate'
import { blank, node, type Project } from '../src/model.ts'
import { visioDrawing } from '../src/vsdx.ts'

async function drawing(doc: Project) {
  const blob = await visioDrawing(
    doc,
    { x: 25, y: 20, width: 500, height: 250 },
    127,
    async () => {
      throw new Error('不应渲染位图')
    },
    new Map([['title', 250]]),
  )
  return unzipSync(new Uint8Array(await blob.arrayBuffer()))
}

test('中文长标题保留特殊字符、换行、字号与锚点，且不裁短文字框', async () => {
  const title = node('text', {
    id: 'title',
    x: 25,
    y: 20,
    w: 100,
    h: 40,
    text: '检索 & <RAG>\n模型 "B"\u0001',
    font: 'Microsoft YaHei',
    size: 20,
    align: 'right',
    underline: true,
    italic: true,
    bold: true,
  })
  const archive = await drawing({ ...blank(), nodes: [title] })
  const page = strFromU8(archive['visio/pages/page1.xml'])
  assert.match(page, /检索 &amp; &lt;RAG&gt;\n模型 &quot;B&quot;�/)
  assert.match(page, /N="Style" V="7"/)
  assert.match(page, /N="Font" V="Microsoft YaHei"/)
  assert.match(page, /N="TxtWidth" V="2.54"/)
  assert.match(page, /N="TxtLocPinX" V="2.54" F="TxtWidth\*1"/)
  assert.match(page, /N="PinY" V="2.3"/)
  assert.doesNotMatch(page, /ForeignData|<Connects>/)
  assert.ok(!archive['visio/pages/_rels/page1.xml.rels'])
})

test('图片以二进制嵌入到本地包中，背景位于图片下层', async () => {
  const bytes = Uint8Array.from([255, 216, 255, 11, 36])
  const photo = node('image', {
    id: 'photo',
    src: `data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}`,
  })
  const archive = await drawing({ ...blank(), nodes: [photo], background: '#ffeedd' })
  const page = strFromU8(archive['visio/pages/page1.xml'])
  assert.deepEqual(archive['visio/media/image1.jpeg'], bytes)
  assert.match(page, /FillForegnd" V="#ffeedd"[\s\S]*ForeignData/)
  assert.match(strFromU8(archive['visio/pages/_rels/page1.xml.rels']), /Target="\.\.\/media\/image1.jpeg"/)
})
