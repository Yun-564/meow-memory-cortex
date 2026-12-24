// meow-memory-cortex — P0-P2 观察期体检（只读）。
// 用法：node scripts/cortex-observe.mjs [memory.db 路径] [dream-debug.log 路径]
// 输出：每维度一行摘要（绿/黄/红判定留给 AI 汇总，脚本只给事实）。
import { DatabaseSync } from 'node:sqlite'
import { existsSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'

const dbPath = process.argv[2] ?? 'D:/记忆/.dsh-meow/memory.db'
const logPath = process.argv[3] ?? join(dirname(dbPath), 'dream-debug.log')
const db = new DatabaseSync(dbPath, { readOnly: true })

const q = (sql, ...args) => db.prepare(sql).all(...args)
const one = (sql, ...args) => db.prepare(sql).get(...args)

const now = Date.now()
const DAY = 86_400_000
const levels = ['soul', 'user', 'project', 'fact', 'lesson', 'topic', 'rules']

// 1. 条目总量与 active
let totalActive = 0
const byLevel = {}
for (const lv of levels) {
  const n = one(`SELECT COUNT(*) AS n FROM ${lv} WHERE status='active'`).n
  byLevel[lv] = n
  totalActive += n
}
console.log(`[P0 总量] active=${totalActive} ${levels.map((l) => `${l}:${byLevel[l]}`).join(' ')}`)

// 2. 最近 3 天被归档的条目（误杀抽查素材）+ 红线检查
const archivedRows = []
for (const lv of levels) {
  const rows = q(`SELECT id, importance, updated_at, content FROM ${lv} WHERE status='archived' AND updated_at > ?`, now - 3 * DAY)
  for (const r of rows) archivedRows.push({ ...r, level: lv })
}
const redline = archivedRows.filter((r) => r.importance >= 4)
console.log(`[P0 归档] 近3天归档=${archivedRows.length} 红线误杀(importance>=4)=${redline.length} ${redline.length > 0 ? '<<< RED' : ''}`)
for (const r of archivedRows.slice(0, 3)) console.log(`  - [${r.level} imp${r.importance}] ${String(r.content).slice(0, 40)}`)

// 3. 检索强化（hit_count 分布）
const hitRows = []
for (const lv of levels) {
  for (const r of q(`SELECT id, hit_count, last_accessed_at, content FROM ${lv} WHERE status='active' AND hit_count > 0`)) hitRows.push(r)
}
hitRows.sort((a, b) => b.hit_count - a.hit_count)
console.log(`[P0 强化] 有命中条目=${hitRows.length} 近3天被用=${hitRows.filter((r) => r.last_accessed_at > now - 3 * DAY).length}`)
for (const r of hitRows.slice(0, 3)) console.log(`  - hit${r.hit_count} ${String(r.content).slice(0, 40)}`)

// 4. vec 覆盖率（P1 写入全量）
const vecN = one(`SELECT COUNT(*) AS n FROM vec`).n
const totalAll = levels.reduce((s, lv) => s + one(`SELECT COUNT(*) AS n FROM ${lv}`).n, 0)
console.log(`[P1 向量] vec=${vecN} 条目=${totalAll} 覆盖率=${totalAll > 0 ? (vecN / totalAll).toFixed(2) : '-'} ${vecN < totalAll ? '(<<< 旧条目无向量，联想覆盖不全)' : ''}`)
// P1 稠密语义向量（本地 ONNX bge-small-zh-v1.5）覆盖：回填中则提示
let denseN = 0
try { denseN = one(`SELECT COUNT(*) AS n FROM dense_vec`).n } catch { denseN = 0 }
console.log(`[P1 稠密] dense_vec=${denseN} 条目=${totalAll} 覆盖率=${totalAll > 0 ? (denseN / totalAll).toFixed(2) : '-'} ${denseN < totalAll ? '(回填中：重启后每轮消息后台补 16 条)' : ''}`)

// 5. dream 日志扫 P0/P2 事件
let decayLines = 0
let consLines = 0
let verifyLines = 0
let logTail = ''
if (existsSync(logPath)) {
  const log = readFileSync(logPath, 'utf8')
  const lines = log.split('\n')
  for (const l of lines) {
    if (l.includes('渐变遗忘归档')) decayLines++
    if (l.includes('consolidate')) consLines++
    if (l.includes('verify')) verifyLines++
  }
  logTail = lines.slice(-6).join('\n')
}
console.log(`[P0/P2 日志] 归档扫描=${decayLines} 归纳轮=${consLines} 验证轮=${verifyLines}`)

// 6. 最近 3 天新写入的 rules（归纳沉淀产物抽查）
const newRules = []
for (const r of q(`SELECT id, content, created_at, source_session FROM rules WHERE created_at > ? ORDER BY created_at DESC LIMIT 5`, now - 3 * DAY)) newRules.push(r)
console.log(`[P2 规律] 近3天新rules=${newRules.length}`)
for (const r of newRules) console.log(`  - ${String(r.content).slice(0, 60)}`)

// 7. P3 改动点（change_point 表，P3 加载后才有）
try {
  const cps = db.prepare(`SELECT id, target_id, status, component FROM change_point`).all()
  const active = cps.filter((r) => r.status === 'active')
  const candidate = cps.filter((r) => r.status === 'candidate')
  const superseded = cps.filter((r) => r.status === 'superseded')
  // 红线检查：改动点挂在 importance≥4 的目标条目上（创建端应拒绝，此处复核）
  let redline = 0
  for (const cp of [...active, ...candidate]) {
    for (const lv of levels) {
      const row = db.prepare(`SELECT importance FROM ${lv} WHERE id = ?`).get(cp.target_id)
      if (row && row.importance >= 4) {
        redline++
        break
      }
    }
  }
  console.log(`[P3 改动点] 总=${cps.length} candidate=${candidate.length} active=${active.length} superseded=${superseded.length} 红线挂点=${redline}${redline > 0 ? ' <<< RED' : ''}`)
  for (const cp of active.slice(0, 3)) console.log(`  - [active] ${String(cp.component).slice(0, 30)}`)
} catch {
  console.log('[P3 改动点] 表不存在（P3 尚未随重启加载）')
}

// 8. P4 persona 蒸馏：soul 层 persona 条目（title=persona 或 content 前缀）
try {
  const pr = db.prepare(`SELECT id, title, content, importance, updated_at, created_at FROM soul WHERE status='active' AND (title='persona' OR lower(content) LIKE 'persona:%' OR lower(content) LIKE 'persona：%')`).all()
  if (pr.length === 0) {
    console.log('[P4 persona] 无 persona 条目（首次蒸馏未发生——dream persona 轮待触发）')
  } else {
    for (const p of pr) {
      const ageDays = ((now - p.updated_at) / DAY).toFixed(1)
      const chars = String(p.content).length
      const over = chars > 400
      console.log(`[P4 persona] id=${p.id.slice(0, 12)} 字数=${chars}${over ? ' <<< 超400' : ''} 更新于${ageDays}天前 imp=${p.importance}`)
      console.log(`  - ${String(p.content).slice(0, 80).replace(/\s+/g, ' ')}`)
    }
  }
} catch {
  console.log('[P4 persona] 读取失败')
}
// 蒸馏轮触发记录（dream-debug.log）
try {
  let personaRounds = 0
  if (existsSync(logPath)) {
    for (const l of readFileSync(logPath, 'utf8').split('\n')) if (l.includes('persona')) personaRounds++
  }
  console.log(`[P4 蒸馏轮] 日志提及 persona 次数=${personaRounds}`)
} catch { /* 忽略 */ }

// 9. P6 树状关联：边计数 + 悬空边检查（from/to 都不在七层表里=脏边）
try {
  const links = db.prepare(`SELECT from_id, to_id, kind FROM link`).all()
  let dangling = 0
  for (const l of links) {
    let found = false
    for (const lv of levels) {
      if (db.prepare(`SELECT 1 FROM ${lv} WHERE id = ?`).get(l.from_id) && db.prepare(`SELECT 1 FROM ${lv} WHERE id = ?`).get(l.to_id)) { found = true; break }
    }
    // 更精确：两端各自存在即可
    let fromOk = false
    let toOk = false
    for (const lv of levels) {
      if (db.prepare(`SELECT 1 FROM ${lv} WHERE id = ?`).get(l.from_id)) fromOk = true
      if (db.prepare(`SELECT 1 FROM ${lv} WHERE id = ?`).get(l.to_id)) toOk = true
    }
    if (!(fromOk && toOk)) dangling++
  }
  console.log(`[P6 关联边] 总=${links.length} 悬空=${dangling}${dangling > 0 ? ' <<< 黄' : ''}`)
} catch {
  console.log('[P6 关联边] link 表不存在（P6 尚未随重启加载）')
}

// 10. P7 情绪人格 + 真情之门
try {
  const em = db.prepare(`SELECT label, valence, arousal, intensity, updated_at FROM emotion_state WHERE id = 1`).get()
  if (em) {
    console.log(`[P7 情绪] ${em.label} 效价=${Number(em.valence).toFixed(2)} 唤醒=${Number(em.arousal).toFixed(2)} 强度=${Number(em.intensity).toFixed(2)} 更新于${((now - em.updated_at) / 3_600_000).toFixed(1)}h前`)
    // 情绪异常告警（2026-12-24 加：防 appraise 误判/异常持续，异常时巡检标黄）
    const val = Number(em.valence), inten = Number(em.intensity)
    const ageH = (now - em.updated_at) / 3_600_000
    const alerts = []
    if (val < -0.3 || inten > 0.85) alerts.push(`效价/强度越界（效价 ${val.toFixed(2)}，强度 ${inten.toFixed(2)}）`)
    if (['愧疚', '沮丧'].includes(em.label) && inten >= 0.5) alerts.push(`持续负面情绪 ${em.label}（强度 ${inten.toFixed(2)}）`)
    if (val < 0 && ageH > 6) alerts.push(`负面情绪已 ${ageH.toFixed(1)}h 未回到基线`)
    console.log(alerts.length ? `[P7 情绪告警] ⚠ ${alerts.join('；')} —— 建议复核 appraisal/近期对话，必要时让用户确认` : '[P7 情绪告警] 无')
  } else {
    console.log('[P7 情绪] 未出生（emotion_state 空——首条用户消息时出生锚定）')
  }
  const gates = db.prepare(`SELECT verdict FROM gate_event`).all()
  const pending = gates.filter((g) => g.verdict === 'pending').length
  console.log(`[P7 真情之门] 越门事件=${gates.length} 待裁决=${pending}${pending > 0 ? ' <<< 待用户裁决' : ''}`)
} catch {
  console.log('[P7 情绪] 表不存在（P7 尚未随重启加载）')
}
db.close()
