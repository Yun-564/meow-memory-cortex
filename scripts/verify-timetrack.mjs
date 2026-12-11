// §7.8 时间感知注入实测：模拟两个会话，打印第二会话首轮注入的【时间感知】段。
// 用法：node scripts/verify-timetrack.mjs
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const lib = await import('../lib/index.js')
const ws = mkdtempSync(join(tmpdir(), 'meow-tt-demo-'))

try {
  const db = lib.getDb(ws)
  const T1 = Date.now() - 2 * 3600_000 // 会话 1 结束于 2 小时前

  // ── 会话 1：写入记忆，窗口活动到 T1 ──
  db.touchWindow('sess-1', ws, T1)
  db.insert({ level: 'fact', content: '会话1写的事实A', importance: 1, created_at: T1 - 100, updated_at: T1 - 100 })
  db.insert({ level: 'rules', content: '会话1写的准则', importance: 2, created_at: T1 - 100, updated_at: T1 - 100 })

  // ── 断开期（T1 之后）的变化 ──
  db.insert({ level: 'fact', content: '断开期新增的事实B', importance: 1, created_at: T1 + 3600_000, updated_at: T1 + 3600_000 })
  db.insert({ level: 'soul', content: '断开期更新的画像：我学会了更主动地做最后把关', importance: 3, created_at: T1 - 100, updated_at: T1 + 3600_000 })
  db.insert({ level: 'lesson', content: '断开期归档的教训', importance: 1, created_at: T1 - 100, updated_at: T1 + 3600_000, status: 'archived' })

  // ── 会话 2：开启 timeTrack 注入（真实环境 touchWindow 由 session 事件触发） ──
  db.touchWindow('sess-2', ws, Date.now())
  const inj = lib.buildInjection(db, ws, 'sess-2', '你好', { timeTrack: { enabled: true } }, '.dsh-meow')
  console.log('===== 会话 2 首轮注入全文 =====')
  console.log(inj?.text ?? '(空)')

  lib.closeAllDbs()
} finally {
  try { rmSync(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) } catch { /* 残留无害 */ }
}
