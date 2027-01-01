// 离线清单、图标、构建标记和响应头。
import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'

// 只有带构建哈希的 /assets/* 才给长期缓存，其余资源每次回源校验。
const headers = `/*
  Cache-Control: public, max-age=0, must-revalidate, no-transform
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
/assets/*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable, no-transform
/assets/*.woff2
  Content-Type: font/woff2
/manifest.webmanifest
  Content-Type: application/manifest+json
/sw.js
  Content-Type: text/javascript
/LICENSE.txt
  Content-Type: text/plain; charset=utf-8
/licenses/*.txt
  Content-Type: text/plain; charset=utf-8
/licenses/*.md
  Content-Type: text/plain; charset=utf-8
`

async function writeManifest(outDir: string): Promise<void> {
  const logo = await readFile('src/logo.svg', 'utf8')
  const icons = []
  for (const size of [192, 512]) {
    const name = `icon-${size}.svg`
    await writeFile(join(outDir, name), logo.replace('<svg ', `<svg width="${size}" height="${size}" `))
    icons.push({ src: `/${name}`, sizes: `${size}x${size}`, type: 'image/svg+xml' })
  }
  await writeFile(join(outDir, 'manifest.webmanifest'), JSON.stringify({
    id: '/',
    name: 'Crestplot',
    short_name: 'Crestplot',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    icons,
    background_color: '#ffffff',
    theme_color: '#ffffff',
  }))
}

// 发布前核对产物清单，缺少或多出任何文件都直接让构建失败。
async function staticFiles(outDir: string): Promise<string[]> {
  const expected = new Set([
    'index.html',
    'manifest.webmanifest',
    'icon-192.svg',
    'icon-512.svg',
    'LICENSE.txt',
    'THIRD_PARTY_NOTICES.md',
    'licenses/Figtree-OFL.txt',
    'licenses/Instrument-Serif-OFL.txt',
    'licenses/JetBrains-Mono-OFL.txt',
    'licenses/vite.md',
  ])
  const paths: string[] = []
  for (const entry of await readdir(outDir, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue
    const path = relative(outDir, join(entry.parentPath, entry.name)).split(sep).join('/')
    const asset = /^assets\/[\w.-]+-[\w-]{8,}\.(?:js|css|svg|woff2)$/.test(path)
    if (!entry.isFile() || (!asset && !expected.delete(path))) {
      throw new Error(`Unexpected static resource: ${path}`)
    }
    paths.push(path)
  }
  if (expected.size) {
    throw new Error(`Missing static resources: ${[...expected].join(', ')}`)
  }
  for (const extension of ['js', 'css', 'svg', 'woff2']) {
    if (!paths.some(path => path.startsWith('assets/') && path.endsWith('.' + extension))) {
      throw new Error(`Missing application assets: *.${extension}`)
    }
  }
  return paths.sort()
}

function integrity(bytes: string | Buffer): string {
  return 'sha256-' + createHash('sha256').update(bytes).digest('base64')
}

export async function writeOffline(outDir: string): Promise<void> {
  await writeManifest(outDir)
  const files: Record<string, string> = {}
  for (const path of await staticFiles(outDir)) {
    const url = path === 'index.html' ? '/' : '/' + path
    files[url] = integrity(await readFile(join(outDir, path)))
  }

  const worker = await readFile('build/sw.js', 'utf8')
  const build = createHash('sha256').update(worker).update(headers).update(JSON.stringify(files)).digest('hex')
  const page = join(outDir, 'index.html')
  const rawHtml = await readFile(page, 'utf8')
  if (!rawHtml.includes('</head>')) {
    throw new Error('Missing </head> in index.html')
  }
  const html = rawHtml.replace('</head>', `<meta name="crestplot-build" content="${build}"></head>`)
  files['/'] = integrity(html)
  await writeFile(page, html)
  await writeFile(join(outDir, '_headers'), headers)
  await writeFile(join(outDir, 'sw.js'), `const build = '${build}'\nconst files = ${JSON.stringify(files)}\n${worker}`)
}
