/** Produce one CSP-locked, self-contained document, including parser licenses. */
import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

const read = name => readFile(name, 'utf8')
const hash = text => createHash('sha256').update(text).digest('base64')
async function bundle(name, define = {}) {
  const result = await build({ entryPoints: [name], define, write: false, bundle: true,
    platform: 'browser', format: 'iife', minify: true, target: 'es2022', legalComments: 'none' })
  return result.outputFiles[0].text
}
const worker = await bundle('src/worker.js')
const script = (await bundle('src/app.js', { WORKER_SOURCE: JSON.stringify(worker) }))
  .replaceAll(/<\/script/ig, '<\\/script')
const css = await read('src/style.css')
const licenses = await Promise.all(['LICENSE', 'node_modules/yaml/LICENSE', 'node_modules/js-yaml/LICENSE'].map(read))
const html = (await read('src/template.html'))
  .replace('SCRIPT_HASH', hash(script))
  .replace('STYLE_HASH', hash(css))
  .replace('APP_STYLE', () => css)
  .replace('APP_SCRIPT', () => script)
  .replace('LICENSES', () => licenses.join('\n\n'))
await mkdir('dist', { recursive: true })
const file = 'dsh-profile-rescue.html'
await writeFile('dist/' + file, html)
const digest = createHash('sha256').update(html).digest('hex')
await writeFile('dist/SHA256SUMS', digest + '  ' + file + '\n')
console.log(file, Buffer.byteLength(html), 'bytes', digest)
