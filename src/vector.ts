/**
 * meow-memory-cortex — P1 语义联想检索：零依赖嵌入层。
 *
 * v1 用「bigram 词频向量 + 余弦」作为 embedding（与 findSimilar 同口径）：
 * 没有真词向量的语义，但能召回与上下文共享词汇结构的记忆——相比纯 BM25
 * 关键词精确匹配，它让"记忆自己浮现"（联想）成为可能，且零新依赖。
 *
 * 存储：vec 表一行一向量（JSON 序列化），写入时同步计算、内容改动时重算；
 * 检索时惰性读取，几千条规模 JS 暴力余弦 <10ms。
 *
 * 未来升级：本模块是 provider 接口——换 onnxruntime-node/bge 或 API embedding
 * 只需替换 embed()/embedRow()，存储与融合层（RRF）不变。
 */

import { tokenize } from './bm25.js'

/** 词频向量（token → 频次）。JSON 可序列化。 */
export type Vec = Record<string, number>

export function embed(text: string): Vec {
  const m: Vec = {}
  for (const t of tokenize(text)) m[t] = (m[t] ?? 0) + 1
  return m
}

/** 记忆条目 → 向量：title + content + keywords 拼接（与 BM25 docText 同口径）。 */
export function embedRow(r: { title?: string | null; content: string; keywords?: string[] }): Vec {
  return embed([r.title ?? '', r.content, ...(r.keywords ?? [])].join(' '))
}

/** 余弦相似度（0=无关，1=同向）。空向量返回 0。 */
export function cosine(a: Vec, b: Vec): number {
  let dot = 0
  let na = 0
  let nb = 0
  for (const v of Object.values(a)) na += v * v
  for (const v of Object.values(b)) nb += v * v
  if (na === 0 || nb === 0) return 0
  const [small, big] = Object.keys(a).length <= Object.keys(b).length ? [a, b] : [b, a]
  for (const [k, v] of Object.entries(small)) {
    const w = big[k]
    if (w) dot += v * w
  }
  return dot / Math.sqrt(na * nb)
}

/**
 * RRF（Reciprocal Rank Fusion）融合两组排序：rank 从 1 起，
 * score = Σ 1/(k + rank)。k=60 是检索社区标准值。
 * 返回 id → 融合分（越大越靠前）。
 */
export function rrf(rankedA: string[], rankedB: string[], k = 60): Map<string, number> {
  const score = new Map<string, number>()
  rankedA.forEach((id, i) => score.set(id, (score.get(id) ?? 0) + 1 / (k + i + 1)))
  rankedB.forEach((id, i) => score.set(id, (score.get(id) ?? 0) + 1 / (k + i + 1)))
  return score
}

/** P1 配置形状（与 defaults/schema/resolveConfig 对齐）。 */
export interface SemanticConfig {
  enabled: boolean
  /** 每消息联想命中追加条数上限（注入预算，防噪音）。 */
  topK: number
  /** RRF 常数。 */
  rrfK: number
  /** 联想命中最小余弦阈值。 */
  minSim: number
  /** 稠密语义向量（本地 ONNX bge-small-zh-v1.5）：模型可用时优先，否则回退词频向量。 */
  dense: boolean
  /** 稠密余弦阈值：bge-small-zh 分布校准（本库随机对中位 ~0.58，相关 ~0.6+），默认 0.58。 */
  denseMinSim: number
  /** 稠密模型目录；空 = <plugin>/models/bge-small-zh-v1.5。 */
  denseModelDir: string
}

export const SEMANTIC_DEFAULTS: SemanticConfig = {
  enabled: true,
  topK: 1,
  rrfK: 60,
  minSim: 0.2,
  dense: true,
  denseMinSim: 0.58,
  denseModelDir: '',
}
