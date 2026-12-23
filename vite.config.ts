import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import crypto from 'node:crypto'
import { defineConfig, type Plugin } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { apiPlugin } from './server/plugin.ts'

// At build: version sw.js's cache from a hash of the emitted files and list the assets to precache: all of them, so a screen that was never opened works offline too.
// Only the .ttf and .woff copies of the fonts are left out: every browser that runs this app takes the .woff2.
function swPrecache(): Plugin {
  let out = 'dist'
  return {
    name: 'learnos-sw-precache',
    apply: 'build',
    configResolved(c) { out = path.resolve(c.root, c.build.outDir) },
    closeBundle() {
      const sw = path.join(out, 'sw.js')
      if (!fs.existsSync(sw)) return
      const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]))
      const assets = fs.existsSync(path.join(out, 'assets')) ? walk(path.join(out, 'assets')).sort() : []
      const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8')
      const own = new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]))
      const url = (f: string) => '/' + path.relative(out, f).split(path.sep).join('/')
      const list = [...new Set([...own, ...assets.map(url).filter((u) => !/\.(ttf|woff|map)$/.test(u))])]
      const h = crypto.createHash('sha256').update(html)
      for (const f of assets) h.update(url(f)).update(fs.readFileSync(f))
      const src = fs.readFileSync(sw, 'utf8')
      const next = src.replace("'learnos-shell-dev'", `'learnos-shell-${h.digest('hex').slice(0, 10)}'`).replace('const PRECACHE = [] // __PRECACHE__', `const PRECACHE = ${JSON.stringify(list)}`)
      if (next === src) throw new Error('sw.js markers not found')
      fs.writeFileSync(sw, next)
    },
  }
}

const version = (JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf8')) as { version?: string }).version ?? 'unknown'

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [react(), apiPlugin(), swPrecache()],
  // React and the database change rarely: in a file of their own they stay cached when the app is updated
  build: { rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'vendor', test: /node_modules[\\/](react|react-dom|scheduler|dexie)[\\/]/ }] } } } },
  server: { port: 5173, strictPort: true, host: '127.0.0.1', fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.learnos-keys*', '**/CONDOM-REPORT.md', '**/server/**', '**/data/**', '**/.learnos-*'] } }, // the sealed-answer file and server code must never be served as static files
  // 20 s: heavy server tests pass alone in ~1-3 s but hit the 5 s default when ~200 files run in parallel
  test: { testTimeout: 20000, setupFiles: ['./src/test-setup.ts'], env: { LEARNOS_FIND: 'off', LEARNOS_KEEP_ORDER: '1', LEARNOS_KEYS_FILE: path.join(os.tmpdir(), 'learnos-test-keys.json') } },
})
