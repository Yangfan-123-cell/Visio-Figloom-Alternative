import assert from 'node:assert/strict'
import test from 'node:test'
import { renderFormula } from '../src/math.ts'

test('公式在离线 SVG 内自包含，尺寸可直接乘以字号', () => {
  for (const tex of [
    String.raw`\mathcal{L} = -\sum_{i=1}^n y_i\log p_i`,
    String.raw`\operatorname{softmax}\left(\frac{QK^\top}{\sqrt{d_k}}\right)V`,
    String.raw`\boldsymbol{\theta} \in \mathbb{R}^{d\times d}`,
    String.raw`\begin{bmatrix}a&b\\c&d\end{bmatrix}`,
    String.raw`\boxed{\text{Encoder}}`,
  ]) {
    const { svg, width, height, error } = renderFormula(tex)
    assert.equal(error, undefined, tex)
    assert.match(svg, /^<svg /)
    assert.match(svg, /width="100%"/)
    assert.match(svg, /height="100%"/)
    assert.match(svg, /fill="currentColor"/)
    assert.match(svg, /<path /)
    assert.doesNotMatch(svg, /<use|<text|href=| id=|style=|NaN|Infinity/)
    const box = svg
      .match(/viewBox="([^"]+)"/)?.[1]
      .split(' ')
      .map(Number)
    assert.ok(box && box.length === 4)
    assert.equal(width, box[2] / 1000)
    assert.equal(height, box[3] / 1000)
    assert.ok(width > 0 && height > 0)
  }
  assert.ok(renderFormula('x').width < 1)
  assert.match(renderFormula('j').svg, /viewBox="-\d+ /)
  assert.ok(renderFormula(String.raw`\frac{x}{y}`).height > 1)
})

test('粘贴带定界符的 LaTeX 复用同一份路径', () => {
  const expected = renderFormula('x_i')
  for (const source of [' $x_i$ ', '$$x_i$$', '\\(x_i\\)', '\\[x_i\\]']) {
    assert.equal(renderFormula(source), expected)
  }
})

test('损坏或不受支持的公式给出错误，不影响后续标签', () => {
  for (const source of ['', 'x_{', '\\BadMacro', 'x'.repeat(3000), '\\text{中文}']) {
    const result = renderFormula(source)
    assert.ok(result.error)
    assert.equal(result.svg, '')
  }
  assert.match(renderFormula('\\alpha').svg, /<path /)
})

test('导入的公式不能加载外部资源、写入属性或定义跨节点命令', () => {
  for (const source of [
    String.raw`\require{html}`,
    String.raw`\href{https://example.com}{x}`,
    String.raw`\ref{abc}`,
    String.raw`\mmlToken{mi}[style="background:url(https://example.com)"]{a}`,
    String.raw`\DeclareMathOperator{\Foo}{foo}`,
    String.raw`\Foo`,
    String.raw`\begin{alignat}{300}x\end{alignat}`,
  ]) {
    assert.ok(renderFormula(source).error, source)
  }
  const result = renderFormula(String.raw`\text{<svg/onload=alert(1)>}`)
  assert.doesNotMatch(result.svg, /onload|alert|script/i)
})
