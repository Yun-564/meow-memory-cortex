/**
 * meow-memory-cortex — P0 渐变遗忘：分层 τ 的激活度衰减。
 *
 * 设计（RFC-001 改造一）：激活度 = 重要度 × e^(-Δt/τ) × (1 + 检索加成)。
 * 这里把「重要度」留给两个打分器各自的 importance 权重，本模块只输出
 * 纯权重因子 factor = decayW × boostW：
 *   decayW = importance≥3 ? 1 : exp(-Δt / τ_tier)     —— 红线豁免（上游既有行为）
 *   boostW = 1 + boost × min(hit_count, boostCap)      —— 间隔重复强化
 *   Δt = now - last_accessed_at（从未被用回退 updated_at，#91 同口径）
 *
 * 为什么惰性闭式重算而不是存激活度列 + 定时衰减：
 *   1. 无状态：多实例/热重载下没有「谁负责衰减」的竞态（上游 claimCheckGate 的教训）；
 *   2. 无漂移：存列 + 定时乘法会随跳帧累积误差，闭式每次从原始信号现算，永不错；
 *   3. 零迁移：hit_count/last_accessed_at 两列上游已有，P0 不加任何列。
 *
 * 自动归档（sweep）：decayW < archiveThreshold 且 importance < 4 的 active 条目
 * → archived。importance≥4 是红线豁免（设计：红线记忆不参与衰减）。
 */

export type DecayTier = 'fast' | 'mid' | 'slow'

export interface DecayConfig {
  enabled: boolean
  /** 分层半衰期（天）：fast=碎事实，mid=项目/话题，slow=准则/画像。 */
  tauFastDays: number
  tauMidDays: number
  tauSlowDays: number
  /** 每次检索命中的强化系数（间隔重复效应）。 */
  boost: number
  /** 检索加成封顶次数。 */
  boostCap: number
  /** 自动归档阈值：decayW 低于该值且 importance<4 → archived；0=关闭自动归档。 */
  archiveThreshold: number
}

/** P0 启动值（设计文档 A-3）：笔记/事实 7 天，项目/话题 30 天，准则/画像 180 天。 */
export const DECAY_DEFAULTS: DecayConfig = {
  enabled: true,
  tauFastDays: 7,
  tauMidDays: 30,
  tauSlowDays: 180,
  boost: 0.2,
  boostCap: 5,
  archiveThreshold: 0.05,
}

/** level → 衰减档位。fact=快；rules/soul/user=慢；其余（lesson/topic/project）=中。 */
export function tierOf(level: string): DecayTier {
  if (level === 'fact') return 'fast'
  if (level === 'rules' || level === 'soul' || level === 'user') return 'slow'
  return 'mid'
}

export function tauOf(tier: DecayTier, cfg: DecayConfig): number {
  const days = tier === 'fast' ? cfg.tauFastDays : tier === 'mid' ? cfg.tauMidDays : cfg.tauSlowDays
  return days * 86_400_000
}

export interface DecayInput {
  level: string
  importance: number
  hit_count?: number
  /** 最后使用时间（#91：被搜过≠被用过，注入/检索命中才刷新）。 */
  last_accessed_at?: number | null
  /** 从未被用时的回退基准（记忆时间戳）。 */
  updated_at?: number
}

/** 衰减权重 (0, 1]：importance≥3 豁免衰减恒 1；其余按最后使用时间连续指数衰减。 */
export function decayWeight(input: DecayInput, now: number, cfg: DecayConfig): number {
  if (input.importance >= 3) return 1
  const tau = tauOf(tierOf(input.level), cfg)
  const last = input.last_accessed_at ?? input.updated_at ?? now
  const dt = Math.max(0, now - last)
  return Math.exp(-dt / tau)
}

/** 检索加成 [1, 1 + boost×cap]。hit_count 累计命中数，cap 封顶防老条目无限膨胀。 */
export function boostWeight(input: DecayInput, cfg: DecayConfig): number {
  return 1 + cfg.boost * Math.min(input.hit_count ?? 0, cfg.boostCap)
}

/** 综合激活度因子 = 衰减 × 加成（替代旧艾宾浩斯分桶权重 recencyWeight）。 */
export function activationFactor(input: DecayInput, now: number, cfg: DecayConfig): number {
  return decayWeight(input, now, cfg) * boostWeight(input, cfg)
}

/** 是否达到自动归档条件：decayW 跌破阈值（红线 importance≥4 永不归档）。 */
export function shouldArchive(input: DecayInput, now: number, cfg: DecayConfig): boolean {
  if (!cfg.enabled || cfg.archiveThreshold <= 0) return false
  if (input.importance >= 4) return false
  return decayWeight(input, now, cfg) < cfg.archiveThreshold
}
