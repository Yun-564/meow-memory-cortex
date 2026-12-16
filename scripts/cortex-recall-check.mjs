/**
 * P1 稠密语义向量「联想质量」检查（2026-12-16）：
 *
 * 用途：重启/回填完之后，不靠感觉，直接量化看三件事——
 *   1. 覆盖：dense_vec 行数 / 记忆条目数（回填是否完成）；
 *   2. 命中：一组「换说法」查询（与目标记忆不共享关键词）能不能被稠密向量召回，
 *      同时跑旧词频向量基线做对比（看联想质量有没有真的提升）；
 *   3. 阈值：相关查询 top-1 的最低分 vs 无关查询 top-1 的最高分，判断 denseMinSim 是否合理。
 *
 * 用法：node scripts/cortex-recall-check.mjs [workspaceDir]
 *   workspaceDir 缺省 D:\记忆（读 <ws>\.dsh-meow\memory.db）
 */
import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const pluginRoot = join(here, '..')
const ws = process.argv[2] ?? 'D:/记忆'
const dbPath = join(ws, '.dsh-meow', 'memory.db')

// ── 1. 读候选（与 hitQuery 同范围：fact/lesson/rules/topic active） ─────────
const db = new DatabaseSync(dbPath, { readOnly: true })
const levels = ['fact', 'lesson', 'rules', 'topic']
const candidates = []
for (const level of levels) {
  const rows = db.prepare(`SELECT id, content, keywords FROM ${level} WHERE status = 'active'`).all()
  for (const r of rows) {
    let kws = []
    try { kws = JSON.parse(r.keywords ?? '[]') } catch { /* ignore */ }
    candidates.push({ id: r.id, level, content: r.content, keywords: kws, text: [r.content, ...kws].join(' ') })
  }
}
let denseCount = 0
try { denseCount = db.prepare('SELECT COUNT(*) AS n FROM dense_vec').get().n } catch { denseCount = -1 }
const totalEntries = (() => {
  let n = 0
  for (const l of ['soul', 'user', 'project', 'fact', 'lesson', 'topic', 'rules']) n += db.prepare(`SELECT COUNT(*) AS n FROM ${l}`).get().n
  return n
})()

// ── 2. 加载稠密模型（与插件同配置：本地模型目录、q8、CLS、归一化） ─────────
const modelDir = join(pluginRoot, 'models', 'bge-small-zh-v1.5')
const { env, pipeline } = await import('@huggingface/transformers')
env.allowRemoteModels = false
env.allowLocalModels = true
env.localModelPath = dirname(modelDir)
const extractor = await pipeline('feature-extraction', 'bge-small-zh-v1.5', { dtype: 'q8' })
const embedDense = async (texts) => (await extractor(texts.map((t) => t.slice(0, 2000)), { pooling: 'cls', normalize: true })).tolist()
const cosine = (a, b) => { let d = 0, na = 0, nb = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i] } return d / Math.sqrt(na * nb) }

// 词频基线（旧 P1 行为）
const { embed, embedRow, cosine: tfCosine } = await import('../lib/index.js')
const tfMap = new Map(candidates.map((c) => [c.id, embedRow({ content: c.content, keywords: c.keywords })]))

// ── 3. 测试集：换说法（与目标条目不共享关键词）+ 无关查询 ─────────────────
const CASES = [
  { q: '我在手机上怎么才能跟你聊天', expect: '手机跟念川聊天项目全脉络' },
  { q: '为什么情绪评价会误判我说的话', expect: '情绪评价器关键词正则过松' },
  { q: '怎么改 B站上的名字', expect: 'B站改昵称实操' },
  { q: '华为手机装那个软件为什么打不开', expect: 'Tailscale Android 在华为鸿蒙 4 上打不开' },
  { q: '出门访问能用哪些隧道', expect: '免费隧道选型实测' },
  { q: '电脑开机怎么自动启动脚本', expect: 'Windows 开机自启落坑' },
  { q: '记忆树是怎么织起来的', expect: '树状关联' },
  { q: '我以后想去哪家公司上班', expect: '求职方向探索' },
  { q: '记忆改造一共有几项', expect: '七项' },
  { q: '你怎么看待自我和 AI 的关系', expect: '自我是主赛道' },
  { q: '想让模型学会新能力要动模型权重吗', expect: '改造第5点难点' },
  { q: '插件写好了怎么发到 npm 上', expect: 'DSH插件发布渠道查证' },
]
const NOISE = ['今天中午吃什么', '讲个冷笑话', '明天天气怎么样', '你觉得这部电影好看吗']

// ── 4. 跑分 ────────────────────────────────────────────────────────────────
const candVecs = await embedDense(candidates.map((c) => c.text))
const denseIdx = new Map(candidates.map((c, i) => [c.id, candVecs[i]]))

let denseHit = 0, denseNoHit = 0, tfHit = 0, tfNoHit = 0
let relMin = 1, relMax = 0
const rows = []
for (const c of CASES) {
  const [qv] = await embedDense([c.q])
  let best = null
  for (const cand of candidates) {
    const v = denseIdx.get(cand.id)
    const s = cosine(qv, v)
    if (best === null || s > best.s) best = { id: cand.id, s, content: cand.content }
  }
  const denseOk = best.content.includes(c.expect)
  denseOk ? denseHit++ : denseNoHit++
  if (best.s < relMin) relMin = best.s
  if (best.s > relMax) relMax = best.s
  // tf 基线 top1
  const qtf = embed(c.q)
  let tbest = null
  for (const cand of candidates) {
    const s = tfCosine(qtf, tfMap.get(cand.id))
    if (tbest === null || s > tbest.s) tbest = { s, content: cand.content }
  }
  const tfOk = tbest.content.includes(c.expect)
  tfOk ? tfHit++ : tfNoHit++
  rows.push(`  [${denseOk ? '✓' : '✗'}] ${c.q}  →  ${best.s.toFixed(3)} ${best.content.replace(/\n/g, ' ').slice(0, 42)}${denseOk ? '' : `（期望含「${c.expect}」）`}`)
}

const noiseRows = []
let noiseMax = 0
for (const q of NOISE) {
  const [qv] = await embedDense([q])
  let best = null
  for (const cand of candidates) {
    const s = cosine(qv, denseIdx.get(cand.id))
    if (best === null || s > best.s) best = { s, content: cand.content }
  }
  if (best.s > noiseMax) noiseMax = best.s
  noiseRows.push(`  ${q}  →  ${best.s.toFixed(3)} ${best.content.replace(/\n/g, ' ').slice(0, 40)}`)
}

// 延迟
const t0 = Date.now()
for (let i = 0; i < 5; i++) await embedDense([CASES[i].q])
const avgMs = (Date.now() - t0) / 5

// ── 5. 报告 ────────────────────────────────────────────────────────────────
const pct = (a, b) => `${a}/${b} (${b === 0 ? 0 : Math.round((a / b) * 100)}%)`
console.log('=== P1 稠密语义联想检查 ===')
console.log(`[覆盖] dense_vec ${denseCount} / 全部条目 ${totalEntries}`)
console.log(`[命中] 换说法查询 top-1 命中：稠密 ${pct(denseHit, CASES.length)} | 词频基线 ${pct(tfHit, CASES.length)}`)
console.log(`[阈值] 相关查询 top-1 分数：最低 ${relMin.toFixed(3)} / 最高 ${relMax.toFixed(3)}；无关查询 top-1：最高 ${noiseMax.toFixed(3)}`)
console.log(`[延迟] 查询向量平均 ${avgMs.toFixed(1)} ms`)
console.log('\n— 逐条（稠密 top-1）—')
console.log(rows.join('\n'))
console.log('\n— 无关查询（应低于 denseMinSim=0.58）—')
console.log(noiseRows.join('\n'))
if (denseCount < totalEntries) console.log(`\n⚠️ 回填未完成：还差 ${totalEntries - denseCount} 条（重启后每轮消息后台补 16 条）`)
