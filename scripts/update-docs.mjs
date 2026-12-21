// Regenerates docs/USER_GUIDE.md from the Help content (src/shared/help/content.ts).
import { spawnSync } from 'node:child_process'
const r = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', 'tests/shared/help.test.ts'], {
  stdio: 'inherit',
  env: { ...process.env, UPDATE_DOCS: '1' }
})
process.exit(r.status ?? 1)
