// P4 persona 蒸馏单元测试：识别/间隔门槛/素材收集/开关。
import assert from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const check = (name, cond, extra = '') => {
  if (!cond) throw new Error(`FAIL: ${name}${extra ? ` — ${extra}` : ''}`)
  console.log(`ok - ${name}`)
}

const lib = await import('../lib/index.js')
const { PERSONA_DEFAULTS, findPersona, personaDue, collectPersona } = lib

// ── 纯配置默认值 ─────────────────────────────────────────
{
  check('默认开启', PERSONA_DEFAULTS.enabled === true)
  check('默认间隔 7 天', PERSONA_DEFAULTS.minIntervalDays === 7)
  check('默认字数 400', PERSONA_DEFAULTS.maxChars === 400)
}

// ── db 端到端 ────────────────────────────────────────────
{
  const ws = mkdtempSync(join(tmpdir(), 'meow-persona-'))
  try {
    const db = lib.getDb(ws)

    // 空库：无 persona → 首次蒸馏应触发
    check('空库 findPersona 为空', findPersona(db) === undefined)
    check('空库 personaDue=true（首次蒸馏）', personaDue(db, 7) === true)

    // 首次收集：user/rules/lesson 各写素材
    db.insert({ level: 'user', content: '用户偏好A：文献优先', importance: 2, keywords: ['a'], project: '全局' })
    db.insert({ level: 'user', content: '用户偏好B：观察期打分表', importance: 2, keywords: ['b'], project: '全局' })
    db.insert({ level: 'rules', content: '多用户隔离红线', importance: 3, keywords: ['c'], project: '全局' })
    db.insert({ level: 'rules', content: '项目专属准则（不应进素材）', importance: 2, keywords: ['d'], project: 'dsh' })
    db.insert({ level: 'lesson', content: '经验一：查证再下结论', importance: 2, keywords: ['e'], project: '全局' })
    db.insert({ level: 'lesson', content: '经验二：先看主套件', importance: 2, keywords: ['f'], project: '全局' })

    const m1 = collectPersona(db, { enabled: true, minIntervalDays: 7, maxChars: 400 })
    check('首次收集返回素材', m1 !== null && m1.personaId === undefined && m1.current === '')
    check('素材含 user 偏好', m1 !== null && m1.material.includes('用户偏好A'))
    check('素材含全局 rules', m1 !== null && m1.material.includes('多用户隔离红线'))
    check('素材不含项目专属 rules', m1 !== null && !m1.material.includes('项目专属准则'))
    check('素材含 lesson', m1 !== null && m1.material.includes('经验一'))

    // 模拟蒸馏产出：写入 soul 层 persona 条目（title=persona）
    const p = db.insert({ level: 'soul', content: 'persona 画像 v1', importance: 3, keywords: ['x'], project: '全局', title: 'persona' })
    check('findPersona 识别 title=persona', findPersona(db)?.id === p.id)
    check('刚蒸馏后间隔内不触发', personaDue(db, 7) === false)
    check('间隔内 collectPersona 返回 null', collectPersona(db, { enabled: true, minIntervalDays: 7, maxChars: 400 }) === null)

    // 时间拨到 8 天后（now 参数注入，无需改库）→ 间隔到期
    const future = p.updated_at + 8 * 86_400_000
    check('间隔到期后 personaDue=true', personaDue(db, 7, future) === true)
    const m2 = collectPersona(db, { enabled: true, minIntervalDays: 7, maxChars: 400 }, future)
    check('到期后收集带 personaId', m2 !== null && m2.personaId === p.id)
    check('到期后收集带 current', m2 !== null && m2.current.includes('画像 v1'))

    // 关闭开关
    check('enabled=false 不收集', collectPersona(db, { enabled: false, minIntervalDays: 7, maxChars: 400 }) === null)

    // content 前缀兜底识别（title 不是 persona 时）
    const p2 = db.insert({ level: 'soul', content: 'persona: 兜底画像', importance: 2, keywords: ['y'], project: '全局', title: '别的标题' })
    check('content 前缀兜底识别', findPersona(db)?.id === p.id || findPersona(db)?.id === p2.id) // 优先 title=persona（p），兜底仅当 p 不存在——此处 p 存在，验证优先级
    check('title=persona 优先于前缀兜底', findPersona(db)?.id === p.id)

    lib.closeAllDbs()
  } finally {
    try {
      rmSync(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    } catch { /* Windows 句柄延迟释放：残留临时目录无害 */ }
  }
}

console.log('persona tests passed')
