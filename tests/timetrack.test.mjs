// §7.8 时间模型单元测试：会话间变化差分（lastForeignActivity / sessionDiff / windowOrder）。
import assert from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const check = (name, cond, extra = '') => {
  if (!cond) throw new Error(`FAIL: ${name}${extra ? ` — ${extra}` : ''}`)
  console.log(`ok - ${name}`)
}

const lib = await import('../lib/index.js')

// ── db 端到端 ────────────────────────────────────────────
{
  const ws = mkdtempSync(join(tmpdir(), 'meow-tt-'))
  try {
    const db = lib.getDb(ws)
    const T0 = 1_000_000_000_000 // 基准时刻（会话 1 的最后活动时间）

    // 首次会话：没有任何其他窗口 → null（不注入差分段）
    check('首次会话无其他窗口 → null', db.lastForeignActivity('sess-1') === null)

    // 会话 1：窗口活动 T0，期间写入两条旧记忆（时间戳 ≤ T0，不该进差分）
    db.touchWindow('sess-1', ws, T0)
    db.insert({ level: 'fact', content: '旧事实', importance: 1, created_at: T0 - 10, updated_at: T0 - 10 })
    db.insert({ level: 'rules', content: '旧准则', importance: 2, created_at: T0 - 10, updated_at: T0 - 10 })

    // 会话 2 视角：上次活动时间 = 会话 1 的 T0
    check('上次活动时间 = 会话1 的 T0', db.lastForeignActivity('sess-2') === T0)

    // 断开期变化（时间戳 > T0）：added / updated / archived 各一
    db.insert({ level: 'fact', content: '新事实', importance: 1, created_at: T0 + 5, updated_at: T0 + 5 })
    db.insert({ level: 'soul', content: '更新的画像', importance: 3, created_at: T0 - 5, updated_at: T0 + 5 })
    db.insert({ level: 'lesson', content: '已归档教训', importance: 1, created_at: T0 - 5, updated_at: T0 + 5, status: 'archived' })

    const diff = db.sessionDiff(T0)
    check('added 统计', diff.added === 1, `added=${diff.added}`)
    check('updated 统计', diff.updated === 1, `updated=${diff.updated}`)
    check('archived 统计', diff.archived === 1, `archived=${diff.archived}`)
    check('important 只收 rules/soul/user', diff.important.length === 1 && diff.important[0].level === 'soul')

    // 事件序：只有 sess-1 有活动
    check('窗口序 = 活动窗口数', db.windowOrder() === 1, `order=${db.windowOrder()}`)

    // 断开期无变化 → 全零
    const quiet = db.sessionDiff(Date.now() + 1)
    check('无变化差分全零', quiet.added === 0 && quiet.updated === 0 && quiet.archived === 0)
    lib.closeAllDbs()
  } finally {
    try {
      rmSync(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    } catch { /* Windows 句柄延迟释放：残留临时目录无害 */ }
  }
}
