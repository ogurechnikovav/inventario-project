import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vite'
import build from '@hono/vite-build/cloudflare-pages'

// Version of the interface: a hash of every file under public/static (see src/page.js).
function assetsVersion(dir = 'public/static') {
  const h = createHash('sha256')
  const walk = d => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = join(d, e.name)
      if (e.isDirectory()) walk(p)
      else { h.update(p); h.update(readFileSync(p)) }
    }
  }
  walk(dir)
  return h.digest('hex').slice(0, 12)
}

export default defineConfig({
  define: { __ASSETS_VERSION__: JSON.stringify(assetsVersion()) },
  plugins: [build({ entry: 'src/index.js' })],
})
