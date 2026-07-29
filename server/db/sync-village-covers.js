// 手动执行入口：node server/db/sync-village-covers.js [数据库路径] [--dry-run]
import { isAbsolute, join, resolve } from 'node:path'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getDb, closeDb } from './connection.js'
import { migrate } from './migrate.js'
import { syncGeneratedVillageCovers } from './village-cover-sync.js'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const args = process.argv.slice(2)
const databaseArg = args.find((arg) => !arg.startsWith('--'))
const databaseFile = databaseArg
  ? (isAbsolute(databaseArg) ? databaseArg : resolve(root, databaseArg))
  : join(root, 'server', 'data', 'app.db')
const db = getDb(databaseFile)
migrate(db)
const result = syncGeneratedVillageCovers(db, {
  dryRun: args.includes('--dry-run'),
  allowPartial: args.includes('--allow-partial'),
})
closeDb(databaseFile)
console.log(JSON.stringify({ database: databaseFile, dryRun: args.includes('--dry-run'), ...result }, null, 2))
