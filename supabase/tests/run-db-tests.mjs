// Preserve the original linked rollback checks by default. A disposable run
// creates its own database and exercises every SQL suite twice.
import { spawnSync } from 'node:child_process'
import process from 'node:process'

const [, , mode, directory, port] = process.argv
if (mode === '--disposable' && directory && (!port || (/^\d+$/.test(port) && Number(port) >= 1024 && Number(port) <= 65535))) {
  process.argv = [process.execPath, 'supabase/tests/rehearse-properties.mjs', directory, port]
  await import('./rehearse-properties.mjs')
} else if (!mode && process.env.npm_execpath) {
  const run = spawnSync(process.execPath, [process.env.npm_execpath, 'run', 'db:test:linked'], { stdio: 'inherit' })
  if (run.error) throw run.error
  process.exitCode = run.status ?? 1
} else {
  throw new Error('Use npm run db:test or npm run db:test -- --disposable <embedded-postgres directory> [port]')
}
