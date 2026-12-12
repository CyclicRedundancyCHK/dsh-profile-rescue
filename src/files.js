export const LIMIT = 1024 * 1024
export const BATCH = 12

export function kind(name) {
  if (name === 'package.json') return 'manifest'
  if (name === 'workspace.json') return 'workspace'
  if (name === 'cordis.patch.yml') return 'patch'
  if (/^cordis\.patch\.yml\.bak-\d{1,16}(?:-\d{1,6})?$/.test(name)) return 'backup'
  return null
}
