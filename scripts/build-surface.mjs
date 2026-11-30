import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const surface = process.argv[2]?.trim()

if (surface !== 'customer' && surface !== 'admin') {
  console.error('Usage: node scripts/build-surface.mjs <customer|admin>')
  process.exit(1)
}

const binExt = process.platform === 'win32' ? '.cmd' : ''
const tscBin = join(root, 'node_modules', '.bin', `tsc${binExt}`)
const viteBin = join(root, 'node_modules', '.bin', `vite${binExt}`)
const env = { ...process.env, VITE_APP_MODE: surface }

execFileSync(tscBin, ['-b'], {
  cwd: root,
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
})

execFileSync(viteBin, ['build', '--outDir', `dist/${surface}`], {
  cwd: root,
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
})
