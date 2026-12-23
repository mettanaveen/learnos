import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { writePrivate } from './privatefile.ts'

it.skipIf(process.platform === 'win32')('only the owner can read a private file, also one made earlier with open permissions', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lo-priv-')), f = path.join(dir, 'k')
  const mode = () => fs.statSync(f).mode & 0o777
  writePrivate(f, 'a'); expect(mode()).toBe(0o600)
  fs.chmodSync(f, 0o644); writePrivate(f, 'b'); expect(mode()).toBe(0o600)
  expect(fs.readFileSync(f, 'utf8')).toBe('b')
  fs.rmSync(dir, { recursive: true })
})
