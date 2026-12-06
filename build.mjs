import { mkdir } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import * as esbuild from 'esbuild'

const rootDir = import.meta.dirname
const manifest = JSON.parse(readFileSync(resolve(rootDir, 'package.json'), 'utf8'))
const pkgId = manifest.name

await mkdir(resolve(rootDir, 'lib'), { recursive: true })

// 1. Host Node ESM bundle (`lib/index.js`)
// Keep all @deepseek-ai/* peer packages external so DSH runtime resolution maps them
// to the running DeepSeek Harness Desktop / CLI installation.
await esbuild.build({
  entryPoints: [resolve(rootDir, 'src/host/index.ts')],
  outfile: resolve(rootDir, 'lib/index.js'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  sourcemap: true,
  external: [
    '@deepseek-ai/*',
    'zod',
    'node:*',
  ],
  banner: {
    js: '// dsh-plugin-swarm host bundle (ESM)',
  },
})

// 2. Client Browser ModuleLoader bundle (`lib/client.js`)
// Matches DeepSeek Harness Desktop & WebUI's window.__ModuleLoader__.load contract:
// wraps CJS output inside a closure factory that resolves platform modules via injected `require`.
const clientExternals = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  'zod',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-dockkit',
  '@deepseek-ai/dsh-client-ui-sidebar-right',
  '@deepseek-ai/dsh-client-ui-session',
]

await esbuild.build({
  entryPoints: [resolve(rootDir, 'src/client/index.tsx')],
  outfile: resolve(rootDir, 'lib/client.js'),
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  sourcemap: true,
  external: clientExternals,
  define: {
    'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV ?? 'production'),
  },
  banner: {
    js: `window.__ModuleLoader__.load({ id: ${JSON.stringify(pkgId)}, factory: (require) => {\nvar module = { exports: {} }; var exports = module.exports;`,
  },
  footer: {
    js: `\nreturn module.exports;\n} });`,
  },
})

console.log(`[build] Built ${pkgId}: lib/index.js & lib/client.js`)
