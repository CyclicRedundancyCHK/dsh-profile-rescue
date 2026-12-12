/** Reproduce with a released dsh CLI. All writes are inside a disposable synthetic home. */
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { inspect } from '../src/check.js'
import { backup, bom, duplicate, json, multiline, patch, quoted, valid } from './fixtures.mjs'

const cli = resolve(process.argv[2] ?? 'node_modules/@deepseek-ai/dsh/lib/bin.js')
const home = await mkdtemp(join(tmpdir(), 'dsh-check-'))
const dir = join(home, 'profiles', 'headless')

function run(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    env: { ...process.env, DSH_HOME: home, DSH_TELEMETRY_DISABLED: '1', DEEPSEEK_API_KEY: '' },
    cwd: home, windowsHide: true, timeout: 30_000, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
  })
  assert.ifError(result.error)
  assert.notEqual(result.status, null)
  return result
}

function dump(ok, reason) {
  const r = run('--profile', 'headless', '--dump-config')
  if (ok) {
    assert.equal(r.status, 0, r.stderr.slice(-500))
    assert.match(r.stdout, /fetchProvider: http/)
  } else {
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, reason)
  }
}

try {
  const version = run('--version').stdout.trim()
  console.log('DSH', version)
  dump(true)
  const original = await readFile(join(dir, json))
  const broken = Buffer.concat([bom, original])
  await writeFile(join(dir, json), broken)
  dump(false, /Unexpected token|not valid JSON/i)
  const fixed = inspect(json, broken)
  assert.deepEqual(fixed.copy, original)
  await writeFile(join(dir, json), fixed.copy)
  dump(true)
  console.log('Manifest BOM reproduced and copy accepted')

  const file = join(dir, patch)
  for (const source of [quoted, multiline, duplicate]) {
    await writeFile(file, source)
    dump(false, /YAML|failed to parse/)
    const result = inspect(patch, Buffer.from(source))
    if (source === duplicate) {
      assert.equal(result.copy, undefined)
      await writeFile(file, inspect(backup, Buffer.from(valid)).copy)
    } else {
      assert.equal(result.code, 'quotes')
      await writeFile(file, result.copy)
    }
    dump(true)
    console.log(result.code, 'reproduced on line', result.line, 'and recovery copy accepted')
  }
  const yamlBom = Buffer.concat([bom, Buffer.from(valid)])
  await writeFile(file, yamlBom)
  dump(version === '0.2.2-rc.5', /Unexpected scalar|failed to parse/)
  await writeFile(file, Buffer.concat([bom, Buffer.from('# comment\n' + valid)]))
  dump(true)
  await writeFile(file, inspect(patch, yamlBom).copy)
  dump(true)
  console.log('Patch BOM behavior checked and copy accepted')

  const require = createRequire(cli)
  const { JsonStorageBackend } = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-storage-json')))
  const backend = new JsonStorageBackend(home)
  try {
    const desc = { name: 'workspace', version: 2, tables: ['workspaces'], layout: 'single' }
    const data = { unit: { name: desc.name, version: 2 }, global: null, tables: {
      workspaces: { first: { name: 'test' }, second: { name: '示例' } },
    } }
    const raw = Buffer.concat([bom, Buffer.from(JSON.stringify(data))])
    const name = 'workspace.json'
    await writeFile(join(home, name), raw)
    await assert.rejects(backend.kv.open(desc), /not valid JSON/)
    await writeFile(join(home, name), inspect(name, raw).copy)
    const handle = await backend.kv.open(desc)
    const recovered = await handle.loadAll()
    assert.deepEqual(recovered.tables, data.tables)
    await handle.close()
    console.log('Storage rejected BOM and loaded both original workspace records after removal')
  } finally {
    await backend.close()
  }
} finally {
  await rm(home, { recursive: true, force: true, maxRetries: 3 })
}
