/**
 * meow-memory-cortex — P3 再巩固带追溯：组件级改动点。
 *
 * 设计（RFC-001 改造四）：
 * - 触发=预测误差门控：检索命中 + 新旧信息冲突才允许创建改动点（无冲突不动；
 *   判定由模型在对话中做出，插件提供工具与机制）；
 * - 机制=Bouton 消退式叠加：原记忆永不改写，改动点作为独立记录追加（原迹保留，
 *   自发恢复=回滚，追溯天然完整）；
 * - 分流=Gershman 潜在原因：同源冲突→改动点（本工具）；异源冲突→新建条目
 *   （memory_remember，工具描述中说明）；
 * - 防漂移=外置大脑四查（组件级/有来源/一致性/打回带建议），agent 侧执行；
 * - 固化=复现 N 次才 candidate→active；失效（superseded）=回滚。
 *
 * 复现信号：目标条目每次被检索命中（bumpHit）即视为一次"复现"（被重复访问≈
 * 冲突被重复证实），candidate 的 repeat_count+1，达 consolidateAt 转 active。
 */

export type ChangePointStatus = 'candidate' | 'active' | 'superseded'

export interface ChangePoint {
  id: string
  /** 关联记忆条目 id（跨层全局唯一）。 */
  target_id: string
  /** 目标条目层级（冗余存储，展示用）。 */
  level: string
  /** 冲突组件（哪一段/哪个字段冲突）。 */
  component: string
  /** 旧值（原记忆中的内容片段）。 */
  old_value: string
  /** 新值（冲突信息支持的正确内容）。 */
  new_value: string
  /** 冲突来源（哪次对话/哪条新事实）。 */
  source: string
  status: ChangePointStatus
  repeat_count: number
  created_at: number
  updated_at: number
}

export interface ChangePointConfig {
  enabled: boolean
  /** candidate 转 active 的复现次数（固化门槛，预测误差需要重复才压过旧迹）。 */
  consolidateAt: number
  /** 单条目 active 改动点上限（防漂移冗余）。 */
  maxActive: number
}

export const CHANGEPOINT_DEFAULTS: ChangePointConfig = {
  enabled: true,
  consolidateAt: 3,
  maxActive: 5,
}

/** P3 配置的活读取器（index.ts apply 期注入，与 consolidate/semantic getter 同模式）。 */
let liveChangePoint: (() => ChangePointConfig) | null = null
export function setChangePointGetter(fn: () => ChangePointConfig): void {
  liveChangePoint = fn
}
export function changePointConfigOf(): ChangePointConfig {
  return liveChangePoint?.() ?? CHANGEPOINT_DEFAULTS
}

/** 红线豁免：importance≥4 的记忆不允许挂改动点（红线记忆不参与改写，设计红线）。 */
export function changePointAllowed(targetImportance: number): boolean {
  return targetImportance < 4
}

/** 复现推进：candidate 达到 consolidateAt 转 active。返回新状态。 */
export function advanceStatus(cp: Pick<ChangePoint, 'status' | 'repeat_count'>, consolidateAt: number): ChangePointStatus {
  if (cp.status !== 'candidate') return cp.status
  return cp.repeat_count >= consolidateAt ? 'active' : 'candidate'
}
