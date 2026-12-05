// After tsc: make the CLI executable and copy the templates. Plain Node, so the build runs the same
// in Windows cmd, PowerShell and POSIX shells (chmod, mkdir -p and cp do not exist in cmd).
import { chmodSync, cpSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
try { chmodSync(join(root, 'dist/cli.js'), 0o755) } catch { /* Windows: no executable bit */ }
mkdirSync(join(root, 'dist/templates'), { recursive: true })
cpSync(join(root, '../../templates'), join(root, 'dist/templates'), { recursive: true })
