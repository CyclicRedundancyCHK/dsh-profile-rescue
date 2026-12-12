export const manifest = '{\r\n  "dsh": { "profile": { "bundles": ["sample"] } },\r\n  "note": "中文 🌊"\r\n}\r\n'
export const bom = Buffer.from([0xef, 0xbb, 0xbf])
export const quoted = '- id: system-prompt\r\n  config:\r\n    personaPrefix: "Check "this" value"\r\n'
export const multiline = [
  '- id: system-prompt',
  '  config:',
  '    personaPrefix: "Use these phrases:',
  '      compare "第一项" and "第二项" carefully,',
  '      then explain the result."',
  '',
].join('\r\n')
export const duplicate = '- id: web\n  config:\n    fetchProvider: http\n    fetchProvider: other\n'
export const valid = '- id: web\n  config:\n    fetchProvider: http\n'
export const backup = 'cordis.patch.yml.bak-1797000000000-1'
export const patch = 'cordis.patch.yml'
export const json = 'package.json'
