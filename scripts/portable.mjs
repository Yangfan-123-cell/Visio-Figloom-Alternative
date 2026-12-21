import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zipSync } from 'fflate'

const root = fileURLToPath(new URL('..', import.meta.url))
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
// 只收录发布文件，避免把开发目录、临时启动页或本机工程带入压缩包。
const bundle = {}
for (const name of ['index.html', 'figloom-ai.mjs', 'LICENSE', 'THIRD_PARTY_NOTICES.txt']) {
  bundle[name] = readFileSync(join(root, 'dist', name))
}
for (const name of ['Figloom.cmd', 'OpenProject.ps1']) {
  bundle[name] = readFileSync(join(root, 'desktop', name))
}
const file = join(root, `Figloom-Portable-${version}.zip`)
writeFileSync(file, zipSync(bundle))
console.log(`Built ${file}`)
