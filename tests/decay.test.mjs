// P0 渐变遗忘单元测试：decay.ts 纯函数 + db.decaySweep 行为。
import assert from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const check = (name, cond, extra = '') => {
  if (!cond) throw new Error(`FAIL: ${name}${extra ? ` — ${extra}` : ''}`)
  console.log(`ok - ${name}`)
}

const DAY = 86_400_000

// lib 是 build 产物；测试跑在 build 之后，用 lib/index.js 的导出。
const lib = await import('../lib/index.js')
const decay = lib

const DEFAULTS = decay.DECAY_DEFAULTS

// ── 分层 τ ─────────────────────────────────────────────
{
  const now = Date.now()
  const fresh = { level: 'fact', importance: 1, last_accessed_at: now }
  check('未过期条目衰减权重≈1', decay.decayWeight(fresh, now, DEFAULTS) > 0.999)

  const agedFact = { level: 'fact', importance: 1, last_accessed_at: now - 7 * DAY }
  const agedRule = { level: 'rules', importance: 1, last_accessed_at: now - 7 * DAY }
  const wFact = decay.decayWeight(agedFact, now, DEFAULTS)
  const wRule = decay.decayWeight(agedRule, now, DEFAULTS)
  check('同样 7 天：fact 快衰减 < rules 慢衰减', wFact < wRule, `fact=${wFact.toFixed(3)} rules=${wRule.toFixed(3)}`)
  check('fact 满一个半衰期衰减到 ~1/e', Math.abs(wFact - Math.exp(-1)) < 0.01, `wFact=${wFact}`)
}

// ── 红线豁免 ───────────────────────────────────────────
{
  const now = Date.now()
  const old = { level: 'fact', importance: 4, last_accessed_at: now - 999 * DAY }
  check('importance≥4 豁免衰减恒 1', decay.decayWeight(old, now, DEFAULTS) === 1)
  check('importance≥4 永不归档', decay.shouldArchive(old, now, DEFAULTS) === false)
}

// ── 检索加成（间隔重复） ────────────────────────────────
{
  const capped = { level: 'fact', importance: 1, hit_count: 100 }
  const some = { level: 'fact', importance: 1, hit_count: 5 }
  const none = { level: 'fact', importance: 1, hit_count: 0 }
  check('加成封顶 = 1 + boost×cap', Math.abs(decay.boostWeight(capped, DEFAULTS) - (1 + 0.2 * 5)) < 1e-9)
  check('满 cap 命中加成正确', Math.abs(decay.boostWeight(some, DEFAULTS) - 2.0) < 1e-9)
  check('零命中无加成', decay.boostWeight(none, DEFAULTS) === 1)
}

// ── 自动归档阈值 ────────────────────────────────────────
{
  const now = Date.now()
  const nearlyDead = { level: 'fact', importance: 1, last_accessed_at: now - 31 * DAY }
  check('fact 31 天跌破 0.05 阈值', decay.decayWeight(nearlyDead, now, DEFAULTS) < 0.05)
  check('fact 31 天应归档', decay.shouldArchive(nearlyDead, now, DEFAULTS) === true)
  const off = { ...DEFAULTS, archiveThreshold: 0 }
  check('archiveThreshold=0 关闭归档', decay.shouldArchive(nearlyDead, now, off) === false)
  const disabled = { ...DEFAULTS, enabled: false }
  check('enabled=false 关闭归档', decay.shouldArchive(nearlyDead, now, disabled) === false)
}

// ── db.decaySweep 端到端 ────────────────────────────────
{
  const ws = mkdtempSync(join(tmpdir(), 'meow-decay-'))
  try {
    const db = lib.getDb(ws)
    const now = Date.now()
    // 一条早该遗忘的 fact、一条红线 rules、一条刚写的 fact
    const dead = db.insert({ level: 'fact', content: '远古琐事', importance: 1, created_at: now - 60 * DAY, updated_at: now - 60 * DAY })
    db.insert({ level: 'rules', content: '安全红线', importance: 4, created_at: now - 60 * DAY, updated_at: now - 60 * DAY })
    const fresh = db.insert({ level: 'fact', content: '新事实', importance: 1 })
    const n = db.decaySweep(DEFAULTS, now)
    check('sweep 归档 1 条（远古 fact）', n === 1, `n=${n}`)
    const after = lib.getDb(ws).findByIdAll(dead.id)
    check('远古 fact 已 archived', after[0].row.status === 'archived')
    check('红线 rules 未被归档', db.findByIdAll(db.list('rules')[0].id)[0].row.status === 'active')
    check('新 fact 未被归档', db.findByIdAll(fresh.id)[0].row.status === 'active')
    const again = db.decaySweep(DEFAULTS, now)
    check('sweep 幂等（第二次 0 条）', again === 0, `again=${again}`)
    db.close()
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
}

console.log('decay tests passed')
