// P2 自动归纳巩固单元测试：聚类（双阈值/频率门槛/典型/特殊点）+ dream 归纳轮注入。
import assert from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const check = (name, cond, extra = '') => {
  if (!cond) throw new Error(`FAIL: ${name}${extra ? ` — ${extra}` : ''}`)
  console.log(`ok - ${name}`)
}

const lib = await import('../lib/index.js')
const { embed, clusterCandidates, CONSOLIDATE_DEFAULTS, collectDreamRounds, buildDreamMessage } = lib

const mk = (id, content) => ({ id, level: 'fact', content, vec: embed(content) })

// ── 聚类：相似度双阈值 ────────────────────────────────────
{
  const cfg = { ...CONSOLIDATE_DEFAULTS, simHigh: 0.4, simLow: 0.2, minSize: 3, maxClusters: 3 }
  const similar = [
    mk('a', '鱼缸水温保持稳定很重要'),
    mk('b', '鱼缸水温稳定才能养好鱼'),
    mk('c', '保持鱼缸水温稳定是养鱼的关键'),
  ]
  const noise = mk('d', '晚饭吃了面条和饺子')
  const clusters = clusterCandidates([...similar, noise], cfg)
  check('相似三件套聚成一簇', clusters.length === 1, JSON.stringify(clusters.length))
  check('噪音不入簇', !clusters[0].members.some((m) => m.id === 'd'))
  check('簇含全部三个成员', clusters[0].members.length === 3)
  check('典型事例在成员中', clusters[0].members.some((m) => m.id === clusters[0].typical.id))
  const nonTypical = clusters[0].members.find((m) => m.id !== clusters[0].typical.id)
  check('非典型成员带特殊点 delta', Array.isArray(nonTypical?.delta) && nonTypical.delta.length > 0, JSON.stringify(nonTypical?.delta))
  // 频率门槛：minSize=4 → 三件套不够，不提案
  const none = clusterCandidates(similar, { ...cfg, minSize: 4 })
  check('minSize 门槛拦截小簇', none.length === 0)
  // 关闭开关
  const off = clusterCandidates(similar, { ...cfg, enabled: false })
  check('enabled=false 不聚类', off.length === 0)
  // maxClusters 上限
  const g1 = [mk('g1a', '股票上涨买入卖出策略'), mk('g1b', '股票买入卖出上涨策略'), mk('g1c', '买入卖出股票的上涨策略')]
  const g2 = [mk('g2a', '猫咪喂食每天两次'), mk('g2b', '每天两次给猫咪喂食'), mk('g2c', '猫咪每天要喂两次食')]
  const both = clusterCandidates([...g1, ...g2], { ...cfg, maxClusters: 2 })
  check('maxClusters 上限生效', both.length <= 2 && both.length >= 1, `n=${both.length}`)
}

// ── dream 轮注入：归纳+验证轮 ─────────────────────────────
{
  const ws = mkdtempSync(join(tmpdir(), 'meow-cons-'))
  try {
    const db = lib.getDb(ws)
    const sid = 's-cons-1'
    const now = Date.now()
    for (const c of ['鱼缸水温保持稳定很重要', '鱼缸水温稳定才能养好鱼', '保持鱼缸水温稳定是养鱼的关键']) {
      db.insert({ level: 'fact', content: c, source_session: sid, created_at: now, updated_at: now })
    }
    db.insert({ level: 'fact', content: '晚饭吃了面条和饺子', source_session: sid, created_at: now, updated_at: now })
    const rounds = collectDreamRounds(db, sid, ws, '.dsh-meow', 2, CONSOLIDATE_DEFAULTS)
    const kinds = rounds.map((r) => r.kind)
    check('rounds 含 consolidate', kinds.includes('consolidate'), JSON.stringify(kinds))
    check('rounds 含 verify', kinds.includes('verify'))
    check('归纳轮在验证轮之前', kinds.indexOf('consolidate') === kinds.indexOf('verify') - 1)
    const cons = rounds[kinds.indexOf('consolidate')]
    check('归纳轮带簇素材', (cons.clusters ?? []).length === 1)
    const msg = buildDreamMessage(db, sid, now, rounds, kinds.indexOf('consolidate'))
    const text = msg.content.map((b) => (typeof b === 'object' && b !== null && 'text' in b ? b.text : '')).join('\n')
    check('归纳消息含典型事例标签', text.includes('典型事例'))
    check('归纳消息含簇成员内容', text.includes('鱼缸水温保持稳定很重要'))
    check('归纳消息含组标记', text.includes('归纳巩固'))
    const vmsg = buildDreamMessage(db, sid, now, rounds, kinds.indexOf('verify'))
    const vtext = vmsg.content.map((b) => (typeof b === 'object' && b !== null && 'text' in b ? b.text : '')).join('\n')
    check('验证消息含三查要求', vtext.includes('覆盖性') && vtext.includes('一致性') && vtext.includes('可逆性'))
    lib.closeAllDbs()
  } finally {
    try {
      rmSync(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    } catch { /* Windows 句柄延迟释放：残留临时目录无害 */ }
  }
}

console.log('cluster tests passed')
