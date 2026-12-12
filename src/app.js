import { en, zh } from './text.js'
import { kind, BATCH, LIMIT } from './files.js'

const el = id => document.getElementById(id)
let t = navigator.language.startsWith('zh') ? zh : en
let windows = navigator.userAgent.includes('Windows')
let state = 'empty'
let reports = []
let generation = 0
let demo = false
let cancel = () => {}
const workerUrl = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }))

function node(type, value, className) {
  const child = document.createElement(type)
  child.textContent = value
  if (className) child.className = className
  return child
}

function save(report) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(new Blob([report.copy], { type: 'application/octet-stream' }))
  link.href = url
  link.download = report.target
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function row({ name, report }) {
  const article = node('article', '', 'file')
  const header = node('div', '', 'filetop')
  const { code, line, column, count } = report
  const style = code === 'ok' || code === 'backup' ? 'ok' : report.copy ? '' : 'stop'
  header.append(node('strong', name ?? t.unknown), node('b', t.status[code] ?? t.status.other, style))
  const key = code !== 'ok' ? code : name === 'package.json' ? 'okManifest'
    : name === 'workspace.json' ? 'okWorkspace' : 'okPatch'
  const position = line ? t.location.replace('{l}', line).replace('{c}', column) : ''
  article.append(header, node('p', position + t.messages[key].replace('{n}', count)))
  if (report.copy && !demo) {
    const button = node('button', t.download.replace('{file}', report.target), 'primary')
    button.onclick = () => save(report)
    article.append(button)
  }
  return article
}

function render() {
  document.documentElement.lang = t === zh ? 'zh-CN' : 'en'
  document.querySelectorAll('[data-key]').forEach(item => { item.textContent = t[item.dataset.key] })
  el('lang').textContent = t === zh ? 'English' : '中文'
  el('win').setAttribute('aria-pressed', String(windows))
  el('unix').setAttribute('aria-pressed', String(!windows))
  el('path').textContent = windows ? '%USERPROFILE%\\.dsh\\profiles\\desktop' : '~/.dsh/profiles/desktop'
  el('storage-path').textContent = windows ? '%USERPROFILE%\\.dsh\\storages' : '~/.dsh/storages'
  const empty = state === 'empty'
  el('action-label').textContent = empty ? t.files : t.result
  el('results').hidden = el('reset').hidden = empty
  el('drop').hidden = el('demo').hidden = !empty
  el('again').disabled = state === 'busy'
  el('notice').textContent = empty ? '' : state === 'busy' ? t.analyzing : state === 'limit' ? t.batch
    : demo ? t.demoLabel : t.done.replace('{n}', reports.length)
  el('rows').replaceChildren(...reports.map(row))
}

function analyze(name, buffer) {
  return new Promise(resolve => {
    const worker = new Worker(workerUrl)
    const timeout = setTimeout(() => finish({ code: 'failed' }), 5000)
    function finish(value) {
      clearTimeout(timeout)
      worker.terminate()
      cancel = () => {}
      resolve(value)
    }
    cancel = () => finish({ code: 'failed' })
    worker.onerror = e => { e.preventDefault(); cancel() }
    worker.onmessage = e => finish(e.data)
    worker.postMessage({ name, buffer }, [buffer])
  })
}

function reset() {
  ++generation
  cancel()
  reports = []
  state = 'empty'
  demo = false
  el('pick').value = ''
  render()
}

async function check(files, sample = false) {
  if (!files.length) return
  reset()
  const current = generation
  demo = sample
  state = files.length > BATCH ? 'limit' : 'busy'
  render()
  if (state === 'limit') return
  for (const file of files) {
    const name = kind(file.name) ? file.name : null
    let report
    try {
      if (!name) report = { code: 'unsupported' }
      else if (file.size > LIMIT) report = { code: 'large' }
      else {
        const buffer = await file.arrayBuffer()
        if (generation !== current) return
        report = await analyze(name, buffer)
      }
    } catch {
      report = { code: 'failed' }
    }
    if (generation !== current) return
    reports.push({ name, report })
  }
  state = 'done'
  render()
}

el('lang').onclick = () => { t = t === en ? zh : en; render() }
el('win').onclick = () => { windows = true; render() }
el('unix').onclick = () => { windows = false; render() }
el('select').onclick = el('again').onclick = () => el('pick').click()
el('pick').onchange = e => check([...e.target.files])
el('reset').onclick = () => { reset(); el('select').focus() }
el('demo').onclick = () => check([
  new File(['\uFEFF{"dsh":{"profile":{"bundles":["sample"]}}}'], 'package.json'),
  new File(['- id: demo\n  config:\n    prefix: "Check "this" value"\n'], 'cordis.patch.yml'),
  new File(['- id: demo\n  disabled: true\n'], 'cordis.patch.yml.bak-1797000000000'),
], true)
document.ondragover = event => {
  event.preventDefault()
  if (state === 'empty') el('drop').classList.add('drag')
}
document.ondragleave = () => el('drop').classList.remove('drag')
document.ondrop = event => {
  event.preventDefault()
  el('drop').classList.remove('drag')
  check([...event.dataTransfer.files])
}
render()
