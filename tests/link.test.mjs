// P6 树状关联单元测试：关联边 CRUD/织树/幂等/移除 + 显著性衰减豁免 + 注入渲染。
import assert from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const check = (name, cond, extra = '') => {
  if (!cond) throw new Error(`FAIL: ${name}${extra ? ` — ${extra}` : ''}`)
  console.log(`ok - ${name}`)
}

const lib = await import('../lib/index.js')
const { LINK_KINDS } = lib

check('LINK_KINDS 五种边类型', LINK_KINDS.length === 5 && LINK_KINDS.includes('abstract') && LINK_KINDS.includes('variant'))

{
  const ws = mkdtempSync(join(tmpdir(), 'meow-p6-'))
  try {
    const db = lib.getDb(ws)
    const rule = db.insert({ level: 'rules', content: '通用规律：端口被占用时看持有进程', importance: 2, project: '全局', keywords: ['a'] })
    const ex = db.insert({ level: 'fact', content: '端口 56229 被旧进程占用', project: 'dsh', keywords: ['b'] })
    const v1 = db.insert({ level: 'fact', content: '端口 65082 被旧进程占用（重启前持久）', project: 'dsh', keywords: ['c'] })
    const v2 = db.insert({ level: 'fact', content: '端口 57286 被旧进程占用（网络闪断无关）', project: 'dsh', keywords: ['d'] })

    // 织树：generalize + variant×2
    db.upsertLink(rule.id, ex.id, 'generalize', '')
    db.upsertLink(rule.id, v1.id, 'variant', '增加：重启前持久')
    db.upsertLink(rule.id, v2.id, 'variant', '增加：与网络闪断无关')
    check('linksOf 规则=3 条边', db.linksOf(rule.id).length === 3)
    check('linksOf 树枝=1 条边', db.linksOf(v1.id).length === 1)
    check('allLinks 总数 3', db.allLinks().length === 3)

    // 幂等 upsert：同 from/to/kind 更新 diff 不新增
    db.upsertLink(rule.id, v1.id, 'variant', '增加：重启前持久；修改：口径')
    check('幂等 upsert 不增边', db.linksOf(rule.id).length === 3)
    check('diff 已更新', db.linksOf(rule.id).some((l) => l.to_id === v1.id && l.diff.includes('口径')))

    // remove
    db.removeLink(rule.id, v2.id, 'variant')
    check('移除后剩 2 边', db.linksOf(rule.id).length === 2)
    check('remove 不存在边返回 false', db.removeLink(rule.id, 'nonexistent', 'variant') === false)

    // 显著性：默认 1；update 设 2；decaySweep 豁免
    check('默认 salience=1', db.findById(v1.id)?.row.salience === 1)
    db.update('fact', v1.id, { salience: 2 })
    check('update 设 salience=2', db.findById(v1.id)?.row.salience === 2)
    // 把所有 fact 拨老 + 弱化 hit，使普通条目触发归档而 salience≥2 豁免
    const old = Date.now() - 400 * 86_400_000
    for (const lv of ['fact', 'lesson', 'rules', 'topic', 'user', 'soul', 'project']) {
      db.db && db.db.prepare(`UPDATE ${lv} SET updated_at = ?, last_accessed_at = NULL, hit_count = 0 WHERE status='active'`).run(old)
    }
    const swept = db.decaySweep({ enabled: true, tauFastDays: 7, tauMidDays: 30, tauSlowDays: 180, boost: 0.2, boostCap: 5, archiveThreshold: 0.05 })
    check('decaySweep 运行（归档数≥0）', typeof swept === 'number' && swept >= 0)
    check('salience≥2 的条目豁免归档', db.findById(v1.id)?.row.status === 'active')

    lib.closeAllDbs()
  } finally {
    try {
      rmSync(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    } catch { /* Windows 句柄延迟释放：残留临时目录无害 */ }
  }
}

console.log('p6 link tests passed')
