// P3 再巩固带追溯单元测试：改动点创建/红线拒绝/复现推进/转正/回滚/渲染。
import assert from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const check = (name, cond, extra = '') => {
  if (!cond) throw new Error(`FAIL: ${name}${extra ? ` — ${extra}` : ''}`)
  console.log(`ok - ${name}`)
}

const lib = await import('../lib/index.js')
const { CHANGEPOINT_DEFAULTS, advanceStatus, changePointAllowed } = lib

// ── 纯函数 ───────────────────────────────────────────────
{
  check('红线豁免：importance≥4 不允许改动点', changePointAllowed(4) === false)
  check('importance<4 允许改动点', changePointAllowed(3) === true)
  check('candidate 复现不足不转正', advanceStatus({ status: 'candidate', repeat_count: 2 }, 3) === 'candidate')
  check('candidate 复现达门槛转 active', advanceStatus({ status: 'candidate', repeat_count: 3 }, 3) === 'active')
  check('active 状态稳定', advanceStatus({ status: 'active', repeat_count: 5 }, 3) === 'active')
  check('superseded 状态稳定', advanceStatus({ status: 'superseded', repeat_count: 0 }, 3) === 'superseded')
}

// ── db 端到端 ────────────────────────────────────────────
{
  const ws = mkdtempSync(join(tmpdir(), 'meow-cp-'))
  try {
    const db = lib.getDb(ws)
    const fact = db.insert({ level: 'fact', content: '3081 端口是喵版 dsh 的入口', importance: 2 })
    const red = db.insert({ level: 'rules', content: '红线规则', importance: 4 })

    // create：正常
    const res = db.createChangePoint(
      { targetId: fact.id, level: 'fact', component: '端口号', oldValue: '3081', newValue: '3000', source: '用户 2026-11-25 纠正' },
      { targetImportance: 2, maxActive: 5 },
    )
    check('创建 candidate 改动点', res.ok === true && res.cp.status === 'candidate')
    const cpId = res.ok ? res.cp.id : ''
    check('原记忆未被改写', db.findById(fact.id)?.row.content.includes('3081') === true)
    check('list 可见 candidate', db.listChangePoints(fact.id, 'candidate').length === 1)

    // create：红线拒绝
    const redRes = db.createChangePoint(
      { targetId: red.id, level: 'rules', component: '全部', oldValue: '', newValue: '改写红线', source: 'x' },
      { targetImportance: 4, maxActive: 5 },
    )
    check('红线记忆拒绝改动点', redRes.ok === false)

    // 复现推进：bumpHit ×2（不足 3）→ 仍 candidate；再 1 次 → active
    db.bumpHit('fact', fact.id)
    db.bumpHit('fact', fact.id)
    check('复现 2 次仍 candidate', db.listChangePoints(fact.id, 'candidate').length === 1)
    db.bumpHit('fact', fact.id)
    check('复现 3 次转 active', db.activeChangePoints(fact.id).length === 1)
    check('candidate 清空', db.listChangePoints(fact.id, 'candidate').length === 0)

    // 手动 approve / reject
    const res2 = db.createChangePoint(
      { targetId: fact.id, level: 'fact', component: '说明', oldValue: '入口', newValue: '服务', source: '测试' },
      { targetImportance: 2, maxActive: 5 },
    )
    const cp2 = res2.ok ? res2.cp.id : ''
    db.approveChangePoint(cp2)
    check('approve 手动转正', db.listChangePoints(fact.id, 'active').some((p) => p.id === cp2))
    db.supersedeChangePoint(cp2)
    check('reject 回滚为 superseded', db.listChangePoints(fact.id, 'superseded').some((p) => p.id === cp2))
    check('回滚后 active 只剩 1 条', db.activeChangePoints(fact.id).length === 1)

    // maxActive 上限
    for (let i = 0; i < 5; i++) {
      db.createChangePoint(
        { targetId: fact.id, level: 'fact', component: `c${i}`, oldValue: '', newValue: `v${i}`, source: 'cap' },
        { targetImportance: 2, maxActive: 5 },
      )
      db.approveChangePoint(db.listChangePoints(fact.id, 'candidate')[0]?.id ?? '')
    }
    const over = db.createChangePoint(
      { targetId: fact.id, level: 'fact', component: 'overflow', oldValue: '', newValue: 'x', source: 'cap' },
      { targetImportance: 2, maxActive: 5 },
    )
    check('maxActive 上限拒绝', over.ok === false)
    lib.closeAllDbs()
  } finally {
    try {
      rmSync(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    } catch { /* Windows 句柄延迟释放：残留临时目录无害 */ }
  }
}

console.log('changepoint tests passed')
