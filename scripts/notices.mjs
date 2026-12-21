import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const dist = join(root, 'dist')
const read = (path) => readFileSync(path, 'utf8').trimEnd()
const { packages } = JSON.parse(read(join(root, 'package-lock.json')))
const sections = ['Figloom — Third-party notices for runtime dependencies']

// 这两个包的著作权声明在源文件头部，根目录的 LICENSE 只有标准协议。
const headers = new Map([
  ['mathjax-full', ['ts/mathjax.ts', 'ts/output/svg/fonts/tex.ts']],
  ['mhchemparser', ['src/mhchemParser.ts']],
])

// npm 的锁文件包含嵌套依赖，也标出了只用于开发的依赖与平台可选包。
for (const [relative, entry] of Object.entries(packages)) {
  if (!relative.startsWith('node_modules/') || entry.dev) continue
  // PDF.js 的 Node 渲染后端及其平台包不进入浏览器构建。
  if (relative.startsWith('node_modules/@napi-rs/canvas') && entry.optional) continue
  const folder = join(root, relative)
  if (entry.optional && !existsSync(folder)) continue
  const pkg = JSON.parse(read(join(folder, 'package.json')))
  const title = `${pkg.name}@${pkg.version} (${pkg.license ?? entry.license ?? 'see package'})`
  const files = readdirSync(folder, { withFileTypes: true })
    .filter((file) => file.isFile() && /^(licen[cs]e|copying|notice|copyright)([.-].*)?$/i.test(file.name))
    .map((file) => file.name)
    .sort()
  const notices = new Set()
  for (const source of headers.get(pkg.name) ?? []) {
    const path = join(folder, source)
    if (!existsSync(path)) continue
    const copyright = read(path).match(/Copyright [^\r\n]+/i)?.[0]
    if (copyright) notices.add(copyright)
  }
  for (const file of files) notices.add(read(join(folder, file)))
  if (pkg.name === 'pdfjs-dist') {
    // 与 paper.ts 内嵌的 CMap、符号字体和图片解码器保持一致。
    for (const file of [
      'cmaps/LICENSE',
      'standard_fonts/LICENSE_FOXIT',
      'wasm/LICENSE_JBIG2',
      'wasm/LICENSE_PDFJS_JBIG2',
      'wasm/LICENSE_OPENJPEG',
      'wasm/LICENSE_PDFJS_OPENJPEG',
    ]) {
      notices.add(`${file}\n${read(join(folder, file))}`)
    }
  }

  if (!files.some((name) => /^(licen[cs]e|copying)/i.test(name))) {
    // mj-context-menu 的 npm 包声明 Apache-2.0，但未附协议文件。复用本地标准文本。
    if (pkg.license === 'Apache-2.0') {
      notices.add(read(join(root, 'node_modules', 'mathjax-full', 'LICENSE')))
    } else {
      console.warn(`未找到独立许可证文件，请核对 ${title}`)
      notices.add(`License declared in package.json. See ${pkg.homepage ?? relative}.`)
    }
  }
  sections.push([title, ...notices].join('\n\n'))
}

mkdirSync(dist, { recursive: true })
copyFileSync(join(root, 'LICENSE'), join(dist, 'LICENSE'))
copyFileSync(join(root, 'desktop', 'figloom-ai.mjs'), join(dist, 'figloom-ai.mjs'))
const separator = `\n\n${'-'.repeat(72)}\n\n`
writeFileSync(join(dist, 'THIRD_PARTY_NOTICES.txt'), `${sections.join(separator)}\n`)
