/** Inspect explicit file bytes. No filesystem, global profile lookup, network or evaluation. */
import { JSON_SCHEMA, Type, load } from 'js-yaml'
import { parseDocument, LineCounter } from 'yaml'

import { kind, LIMIT } from './files.js'
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const encoder = new TextEncoder()
const expression = Symbol('inert expression')
const tag = 'tag:yaml.org,2002:js'
const classic = JSON_SCHEMA.extend(new Type(tag, {
  kind: 'scalar', resolve: source => typeof source === 'string', construct: () => expression,
}))
const modern = { tag, resolve: () => expression }

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function checkJson(type, text, bytes) {
  const bom = text.startsWith('\uFEFF')
  let manifest
  try {
    manifest = JSON.parse(bom ? text.slice(1) : text)
  } catch (error) {
    const match = /line (\d+) column (\d+)\)?$/.exec(error.message)
    return { code: 'json', ...(match && { line: Number(match[1]), column: Number(match[2]) }) }
  }
  if (type === 'workspace') {
    if (manifest?.unit?.name !== 'workspace' || manifest.unit.version !== 2 ||
        !object(manifest.tables?.workspaces)) return { code: 'workspace' }
    return bom ? { code: 'workspaceBom', copy: bytes.subarray(3), target: 'workspace.json' }
      : { code: 'ok', count: Object.keys(manifest.tables.workspaces).length }
  }
  const list = manifest?.dsh?.profile?.bundles
  if (!object(manifest) || !object(manifest.dsh?.profile) ||
      !Array.isArray(list) || list.some(item => typeof item !== 'string' || !item.trim())) {
    return { code: 'profile' }
  }
  // Preserve whitespace, key order, line endings, and every byte after the signature.
  return bom ? { code: 'bom', count: list.length, copy: bytes.subarray(3), target: 'package.json' }
    : { code: 'ok', count: list.length }
}

function rows(value) {
  return Array.isArray(value) && value.every(object)
}

function inspectYaml(text) {
  let oldError
  let stable
  try {
    stable = load(text, { schema: classic })
  } catch (error) {
    oldError = { code: error.reason === 'duplicated mapping key' ? 'duplicate' : 'yaml',
      ...(error.mark && { line: error.mark.line + 1, column: error.mark.column + 1 }) }
  }
  let next
  try {
    const lines = new LineCounter()
    const doc = parseDocument(text, { schema: 'core', customTags: [modern], prettyErrors: false, lineCounter: lines })
    const problem = doc.errors[0] ?? doc.warnings[0]
    if (problem) {
      const { line, col } = lines.linePos(problem.pos[0])
      return oldError ?? { code: problem.code === 'DUPLICATE_KEY' ? 'duplicate' : 'yaml', line, column: col }
    }
    next = doc.toJS({ maxAliasCount: 100 })
  } catch {
    return oldError ?? { code: 'yaml' }
  }
  if (oldError) return oldError
  if (!rows(stable) || !rows(next) || stable.length !== next.length) return { code: 'rows' }
  return { code: 'ok', count: stable.length }
}

/** Only suggest escaping paired inner quotes on the reported line of a simple scalar. */
function quotedCopy(text, issue) {
  if (issue.code !== 'yaml' || !issue.line) return
  const lines = text.split(/(\r\n|\n|\r)/)
  const index = 2 * (issue.line - 1)
  const current = lines[index] ?? ''
  const scalar = /^([ ]*)(?:- +)?[a-zA-Z_][\w-]*: +"/
  const start = scalar.exec(current)
  const end = /" *$/.exec(current)
  const left = start?.[0].length ?? 0
  const right = end?.index ?? current.length
  const middle = current.slice(left, right)
  if (/[\\#\t]/.test(middle) || middle.includes('":') || !/^[^"]*(?:"[^"]+"[^"]*){1,4}$/.test(middle)) return
  if (!start || !end) {
    // Allow a three-line string with all inner quotes on the middle line.
    const above = lines[index - 2] ?? ''
    const below = lines[index + 2] ?? ''
    const open = scalar.exec(above)
    if (start || end || !open || !/^[^"\\#]+$/.test(above.slice(open[0].length)) ||
        !/^[^"\\#]+" *$/.test(below)) return
    const continuation = open[1] + ' '
    if (![current, below].every(line => line.startsWith(continuation) &&
      !/^ +(?:-|!!|[\w-]+:)/.test(line))) return
  }
  const firstQuote = left + middle.indexOf('"')
  if (issue.column < firstQuote + 1 || issue.column > firstQuote + 3) return
  lines[index] = current.slice(0, left) + middle.replaceAll('"', '\\"') + current.slice(right)
  const candidate = lines.join('')
  if (inspectYaml(candidate).code === 'ok') return { copy: encoder.encode(candidate), count: middle.split('"').length - 1 }
}

/** The result contains no parser messages, input excerpts or configuration values. Only copy is downloadable. */
export function inspect(name, bytes) {
  const type = kind(name)
  if (!type) return { code: 'unsupported' }
  if (bytes.byteLength > LIMIT) return { code: 'large' }
  let text
  try {
    text = decoder.decode(bytes)
  } catch {
    return { code: 'encoding' }
  }
  if (text.includes('\0')) return { code: 'encoding' }
  if (type === 'manifest' || type === 'workspace') return checkJson(type, text, bytes)

  const report = inspectYaml(text)
  if (report.code !== 'ok' && text.startsWith('\uFEFF') && !text.startsWith('\uFEFF\uFEFF')) {
    if (inspectYaml(text.slice(1)).code === 'ok') {
      return { code: 'patchBom', copy: bytes.subarray(3), target: 'cordis.patch.yml' }
    }
  }
  if (type === 'backup') {
    return report.code === 'ok' ? { ...report, code: 'backup', copy: bytes, target: 'cordis.patch.yml' } : report
  }
  const suggestion = quotedCopy(text, report)
  return suggestion ? { ...report, ...suggestion, code: 'quotes', target: 'cordis.patch.yml' } : report
}
