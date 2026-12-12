import test from 'node:test'
import assert from 'node:assert/strict'
import { inspect } from '../src/check.js'
import { LIMIT, kind } from '../src/files.js'
import { backup, bom, duplicate, json, manifest, multiline, patch, quoted, valid } from './fixtures.mjs'

const check = (name, text) => inspect(name, Buffer.from(text))

test('recognize only supported DSH names, including numbered patch backups', () => {
  assert.equal(kind(backup), 'backup')
  assert.equal(kind('cordis.patch.yml.bak-1797000000000'), 'backup')
  for (const name of ['.credentials.yaml', 'secret.txt', '../package.json', 'cordis.yml', 'cordis.patch.yml.bak-anything']) {
    assert.deepEqual(check(name, 'sensitive'), { code: 'unsupported' })
  }
})

test('remove exactly three bytes from a BOM-prefixed manifest and retain CRLF, emoji, spaces and trailing newline', () => {
  const bytes = Buffer.concat([bom, Buffer.from(manifest)])
  const report = inspect(json, bytes)
  assert.equal(report.code, 'bom')
  assert.equal(report.target, json)
  assert.equal(report.count, 1)
  assert.deepEqual(report.copy, Buffer.from(manifest))
  assert.deepEqual(inspect(json, report.copy), { code: 'ok', count: 1 })
  assert.deepEqual(bytes, Buffer.concat([bom, Buffer.from(manifest)]))
})

test('do not repair a damaged, double-BOM, non-profile or malformed manifest', () => {
  for (const bad of ['\ufeff{"bad":', '\ufeff\ufeff' + manifest, 'null', '[]', '{"name":"x"}',
    '{"dsh":{"profile":{"bundles":[null]}}}', '{"dsh":{"profile":{"bundles":[""]}}}']) {
    const report = check(json, bad)
    assert.equal(report.copy, undefined)
    assert.ok(['profile', 'json'].includes(report.code))
  }
})

test('refuse invalid UTF-8, UTF-16, NUL bytes, and excessive input', () => {
  for (const bytes of [Buffer.from([0xff, 0x80]), Buffer.from(manifest, 'utf16le'), Buffer.from('\0')]) {
    assert.equal(inspect(json, bytes).code, 'encoding')
  }
  assert.equal(inspect(patch, Buffer.alloc(LIMIT + 1)).code, 'large')
})

test('accept valid DSH entries and inert !!js', () => {
  const sample = '- id: demo\n  disabled: !!js globalThis.__dshExecuted = true\n'
  assert.equal(check(patch, sample).code, 'ok')
  assert.equal(globalThis.__dshExecuted, undefined)
  assert.deepEqual(check(patch, '[]'), { code: 'ok', count: 0 })
})

test('remove a YAML BOM only when it blocks parsing and the remaining patch is accepted', () => {
  const result = check(patch, '\ufeff' + valid)
  assert.equal(result.code, 'patchBom')
  assert.deepEqual(result.copy, Buffer.from(valid))
  assert.equal(check(patch, '\ufeff# header\n' + valid).code, 'ok')
  assert.equal(check(patch, '\ufeff' + duplicate).copy, undefined)
})

test('recognize the workspace table and keep all records byte-for-byte', () => {
  const source = '{"unit":{"name":"workspace","version":2},"tables":{"workspaces":{"a":{},"b":{}}}}'
  const result = check('workspace.json', '\ufeff' + source)
  assert.equal(result.code, 'workspaceBom')
  assert.deepEqual(result.copy, Buffer.from(source))
  assert.deepEqual(check('workspace.json', source), { code: 'ok', count: 2 })
  assert.equal(check('workspace.json', '\ufeff' + manifest).copy, undefined)
  assert.equal(check('workspace.json', source.replace('2', '3')).code, 'workspace')
})

test('suggest a narrow two-character change for the single-line quote case', () => {
  const report = check(patch, quoted)
  assert.equal(report.line, 3)
  assert.equal(report.code, 'quotes')
  assert.equal(report.count, 2)
  assert.equal(report.target, patch)
  assert.equal(new TextDecoder().decode(report.copy), quoted.replace('"this"', '\\"this\\"'))
  assert.equal(inspect(patch, report.copy).code, 'ok')
})

test('handle two quote pairs on a three-line scalar and preserve all line endings', () => {
  const report = check(patch, multiline)
  assert.equal(report.line, 4)
  assert.equal(report.count, 4)
  assert.equal(report.code, 'quotes')
  const fixed = multiline.replace('"第一项"', '\\"第一项\\"').replace('"第二项"', '\\"第二项\\"')
  assert.equal(new TextDecoder().decode(report.copy), fixed)
  assert.equal(inspect(patch, report.copy).code, 'ok')
})

test('identify duplicate keys without picking a winner or returning a source excerpt', () => {
  const report = check(patch, duplicate)
  assert.equal(report.code, 'duplicate')
  assert.equal(report.line, 4)
  assert.equal(report.copy, undefined)
  assert.ok(!JSON.stringify(report).includes('fetchProvider'))
})

test('decline to rewrite comments, escapes, incomplete scalars, bad backups and multiple faults', () => {
  for (const bad of [quoted.replace('this', 'with #'), quoted.replace('this', 'path\\file'),
    quoted.replace('this"', 'this'), quoted + duplicate, '---\n' + valid + '---\n' + valid,
    '- id: unknown\n  disabled: !js danger\n', '- id: foo\n  config: *missing\n']) {
    const report = check(patch, bad)
    assert.equal(report.copy, undefined)
    assert.notEqual(report.code, 'ok')
  }
  assert.equal(check(backup, quoted).copy, undefined)
})

test('a syntax-valid backup yields the unchanged bytes under the active filename', () => {
  const report = check(backup, valid)
  assert.equal(report.code, 'backup')
  assert.equal(report.target, patch)
  assert.equal(report.count, 1)
  assert.deepEqual(report.copy, Buffer.from(valid))
})

test('reject non-list patch documents and non-mapping rows', () => {
  for (const input of ['id: foo', '[]\n- missing', '- null', '- [x]', '- 8', '']) {
    assert.ok(['rows', 'yaml'].includes(check(patch, input).code))
  }
})

test('never expose parser messages or snippets in diagnostics', () => {
  for (const [name, source] of [[patch, '- id: foo\n  config: [PRIVATE_CANARY'], [json, '{"PRIVATE_CANARY": bad}']]) {
    assert.ok(!JSON.stringify(check(name, source)).includes('PRIVATE_CANARY'))
  }
})
