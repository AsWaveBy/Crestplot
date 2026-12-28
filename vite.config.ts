import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { defineConfig, type UserConfig } from 'vite'
import { writeOffline } from './build/offline.ts'

const local = { host: 'localhost', port: 4174, strictPort: true }
const publicDir = 'node_modules/.crestplot-assets'
// 左栏底部显示为「v0.1 公测」/「v0.1 beta」。
const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
const versionLabel = 'v' + version.split('.').slice(0, 2).join('.')

export default defineConfig(({ isPreview }): UserConfig => {
  if (!isPreview) {
    rmSync(publicDir, { recursive: true, force: true })
    mkdirSync(`${publicDir}/licenses`, { recursive: true })
    cpSync('LICENSE', `${publicDir}/LICENSE.txt`)
    cpSync('THIRD_PARTY_NOTICES.md', `${publicDir}/THIRD_PARTY_NOTICES.md`)
    for (const font of ['Figtree', 'JetBrains-Mono']) {
      cpSync(`src/assets/fonts/${font}-OFL.txt`, `${publicDir}/licenses/${font}-OFL.txt`)
    }
    cpSync('node_modules/vite/LICENSE.md', `${publicDir}/licenses/vite.md`)
  }
  return {
    publicDir,
    server: local,
    preview: local,
    define: { __VERSION__: JSON.stringify(versionLabel) },
    // 小图标和字体也输出成独立文件，离线清单逐个核对。
    build: { target: 'esnext', assetsInlineLimit: 0 },
    plugins: [{
      name: 'crestplot-static',
      apply: 'build',
      transformIndexHtml: html => html.replace(' ws://localhost:4174', ''),
      async writeBundle(options) {
        await writeOffline(options.dir!)
      },
    }],
  }
})
