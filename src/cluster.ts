/**
 * meow-memory-cortex — P2 自动归纳巩固：候选聚类。
 *
 * 判据（RFC-001 改造三）= 相似度双阈值 × 出现频率 × 与既有规律一致性：
 *   - 相似度双阈值：sim ≥ simHigh → 并入簇（合并）；sim ∈ [simLow, simHigh) →
 *     记入"近邻"（保留各自条目、共享特征提示，不并入）；< simLow → 无关；
 *   - 出现频率（CLS）：簇规模 < minSize 不进入归纳提案——"两条相似≠该合并，
 *     多条重复指向同一模式才抽象"；
 *   - 与既有规律一致性：不在本模块判定——归纳轮由 AI 用记忆工具判断
 *     "吸收进既有规律 / 新建规律 / 冲突记例外"（图式整合，Tse 2007）。
 *
 * 算法：贪心吸收聚类（种子=平均相似度最高者，迭代吸收 sim≥simHigh 者，
 * 质心随吸收更新）；典型事例=距质心最近的成员；特殊点=非典型成员相对典型
 * 的高频差异词（delta 编码，图式例外槽）。
 */

import { cosine, type Vec } from './vector.js'

export interface ClusterItem {
  id: string
  level: string
  content: string
  vec: Vec
}

export interface ClusterMember extends ClusterItem {
  /** 与最终质心的余弦相似度。 */
  sim: number
  /** 非典型成员的特殊点：相对典型的高频差异词（图式例外槽 delta）。 */
  delta?: string[]
}

export interface Cluster {
  members: ClusterMember[]
  /** 距质心最近的成员（典型事例层：规律的代表性实例）。 */
  typical: ClusterMember
  /** sim ∈ [simLow, simHigh) 的近邻：不并入、共享特征提示。 */
  near: ClusterMember[]
  centroid: Vec
  /** 簇内成员与质心的平均相似度（提案排序用）。 */
  avgSim: number
}

export interface ConsolidateConfig {
  enabled: boolean
  /** 并入簇的最小相似度（双阈值上界）。 */
  simHigh: number
  /** 近邻提示的最小相似度（双阈值下界）。 */
  simLow: number
  /** 最小簇规模（出现频率门槛）。 */
  minSize: number
  /** 一次 dream 最多提案的簇数。 */
  maxClusters: number
}

export const CONSOLIDATE_DEFAULTS: ConsolidateConfig = {
  enabled: true,
  // 2026-12-14 校准：tf 词频向量对中文短文本余弦普遍偏低（实测真实库同主题
  // 条目对最高 0.386），0.4 门槛导致任何簇都聚不出来。降到 0.32/0.16。
  simHigh: 0.32,
  simLow: 0.16,
  minSize: 3,
  maxClusters: 3,
}

function centroidOf(items: ClusterItem[]): Vec {
  const c: Vec = {}
  for (const it of items) for (const [k, v] of Object.entries(it.vec)) c[k] = (c[k] ?? 0) + v
  return c
}

/** a 相对 b 的高频差异词（频次差 > 0，降序 top n）。 */
function topDiffTokens(a: Vec, b: Vec, n = 5): string[] {
  const diffs: Array<[string, number]> = []
  for (const [k, v] of Object.entries(a)) {
    const d = v - (b[k] ?? 0)
    if (d > 0) diffs.push([k, d])
  }
  diffs.sort((x, y) => y[1] - x[1])
  return diffs.slice(0, n).map(([k]) => k)
}

export function clusterCandidates(items: ClusterItem[], cfg: ConsolidateConfig): Cluster[] {
  if (!cfg.enabled || items.length === 0) return []
  const simCache = new Map<string, number>()
  const sim = (a: ClusterItem, b: ClusterItem): number => {
    const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`
    let s = simCache.get(key)
    if (s === undefined) {
      s = cosine(a.vec, b.vec)
      simCache.set(key, s)
    }
    return s
  }
  const used = new Set<string>()
  const clusters: Cluster[] = []
  // 种子按平均相似度降序（核心成员优先当种子，避免边缘条目抢先拉走簇）。
  const seeds = [...items].sort((x, y) => {
    const ax = items.reduce((s, o) => s + (o.id === x.id ? 0 : sim(x, o)), 0)
    const ay = items.reduce((s, o) => s + (o.id === y.id ? 0 : sim(y, o)), 0)
    return ay - ax
  })
  for (const seed of seeds) {
    if (used.has(seed.id)) continue
    const members: ClusterMember[] = [{ ...seed, sim: 1 }]
    used.add(seed.id)
    let centroid = centroidOf(members)
    let changed = true
    while (changed) {
      changed = false
      for (const it of items) {
        if (used.has(it.id)) continue
        const s = cosine(centroid, it.vec)
        if (s >= cfg.simHigh) {
          members.push({ ...it, sim: s })
          used.add(it.id)
          centroid = centroidOf(members)
          changed = true
        }
      }
    }
    if (members.length < cfg.minSize) continue // 频率门槛：不进提案
    const near: ClusterMember[] = []
    for (const it of items) {
      if (used.has(it.id) || members.some((m) => m.id === it.id)) continue
      const s = cosine(centroid, it.vec)
      if (s >= cfg.simLow && s < cfg.simHigh) near.push({ ...it, sim: s })
    }
    near.sort((a, b) => b.sim - a.sim)
    // 典型事例 = 距质心最近
    let typical = members[0]
    let best = -1
    for (const m of members) {
      const s = cosine(centroid, m.vec)
      if (s > best) {
        best = s
        typical = m
      }
    }
    // 特殊点（delta）：非典型成员相对典型的高频差异词
    for (const m of members) {
      if (m.id !== typical.id) m.delta = topDiffTokens(m.vec, typical.vec)
    }
    const avgSim = members.reduce((s, m) => s + cosine(centroid, m.vec), 0) / members.length
    clusters.push({ members, typical, near, centroid, avgSim })
    if (clusters.length >= cfg.maxClusters) break
  }
  clusters.sort((a, b) => b.avgSim - a.avgSim)
  return clusters
}
