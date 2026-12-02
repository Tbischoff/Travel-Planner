import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

export default defineConfig({
  plugins: [vue(), {
    name: 'travel-planner-pwa',
    apply: 'build',
    closeBundle() {
      const dir = resolve('dist')
      const assets = readdirSync(resolve(dir, 'assets')).map(name => '/assets/' + name)
      const shell = ['/index.html', '/manifest.webmanifest', '/icon-v3.svg', ...assets]
      const template = readFileSync('src/pwa/sw-template.js', 'utf8')
      const build = createHash('sha256').update(template).update(shell.map(path => readFileSync(resolve(dir, '.' + path))).reduce((hash, bytes) => hash.update(bytes), createHash('sha256')).digest('hex')).digest('hex').slice(0, 16)
      writeFileSync(resolve(dir, 'version.json'), JSON.stringify({ version: '3.0.0-dev', build }))
      writeFileSync(resolve(dir, 'sw.js'), template.replace('__BUILD__', build).replace('__SHELL__', JSON.stringify(shell)))
    }
  }],
  build: { outDir: 'dist' },
})
