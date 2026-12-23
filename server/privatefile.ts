import fs from 'node:fs'

// Files with keys or the learner's data: only this computer account may read them. The mode only counts when a file is created, so an older file is tightened too.
// Windows has no such modes; there the user folder's own permissions apply.
export function writePrivate(file: string, text: string) {
  fs.writeFileSync(file, text, { mode: 0o600 })
  tighten(file)
}
export function tighten(file: string) { try { fs.chmodSync(file, 0o600) } catch { /* not supported on this system */ } }
