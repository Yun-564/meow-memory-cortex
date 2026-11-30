/**
 * meow-memory-cortex — P4 persona 蒸馏：睡眠期皮层转移。
 *
 * 设计（RFC-001 改造五·行为改变近路 / 设计文档 7.4-2）：
 * - persona 蒸馏 = 睡眠期皮层转移：dream 期间定期把记忆库沉淀的行为准则
 *   （user 偏好 / 全局 rules / 高频 lesson）提炼进一条 persona 自我画像；
 * - persona 存 soul 层（=「我该成为什么样」的自我描述），首轮注入自带
 *   （soul 层在【关于你】区全量注入）——行为层成长，不碰权重；
 * - 慢转移：minIntervalDays 间隔门槛（睡眠期才转移，不是每轮）；
 * - 增量更新：已有 persona 时保留仍有效部分，合并新沉淀（蒸馏≠重写）。
 */

import type { MemoryDb, MemoryRow } from './db.js'

export interface PersonaConfig {
  enabled: boolean
  /** 两次蒸馏的最小间隔（天）——睡眠期慢转移节奏。 */
  minIntervalDays: number
  /** persona 描述字数上限（注入预算约束）。 */
  maxChars: number
}

export const PERSONA_DEFAULTS: PersonaConfig = {
  enabled: true,
  minIntervalDays: 7,
  maxChars: 400,
}

/** P4 配置活读取器（index.ts apply 期注入，与 consolidate/changepoint getter 同模式）。 */
let livePersona: (() => PersonaConfig) | null = null
export function setPersonaGetter(fn: () => PersonaConfig): void {
  livePersona = fn
}
export function personaConfigOf(): PersonaConfig {
  return livePersona?.() ?? PERSONA_DEFAULTS
}

/** persona 条目识别：title==='persona' 优先；其次 content 以 'persona:'（半角/全角冒号均认）开头（兜底）。 */
export function findPersona(db: Pick<MemoryDb, 'list'>): MemoryRow | undefined {
  for (const r of db.list('soul')) {
    if (r.status !== 'active') continue
    if (r.title === 'persona') return r
  }
  for (const r of db.list('soul')) {
    if (r.status !== 'active') continue
    const c = r.content.trim().toLowerCase()
    if (c.startsWith('persona:') || c.startsWith('persona：')) return r
  }
  return undefined
}

export interface PersonaMaterial {
  /** 现有 persona 条目 id（无则 undefined——蒸馏轮指示模型新建）。 */
  personaId?: string
  /** 现有 persona 正文（无则空串）。 */
  current: string
  /** 素材块（user 偏好 + 全局 rules + 高频 lesson）。 */
  material: string
}

const CLIP = 200
const USER_MAX = 20
const RULES_MAX = 10
const LESSON_MAX = 8

/** 蒸馏间隔是否已到（无 persona 时恒成立=首次蒸馏）。 */
export function personaDue(db: Pick<MemoryDb, 'list'>, minIntervalDays: number, now: number = Date.now()): boolean {
  const p = findPersona(db)
  if (!p) return true
  return now - p.updated_at >= minIntervalDays * 86_400_000
}

/** 收集蒸馏素材。返回 null = 本轮不蒸馏（未启用 / 间隔未到 / 无素材）。 */
export function collectPersona(db: Pick<MemoryDb, 'list'>, cfg: PersonaConfig, now: number = Date.now()): PersonaMaterial | null {
  if (!cfg.enabled) return null
  const existing = findPersona(db)
  if (existing && now - existing.updated_at < cfg.minIntervalDays * 86_400_000) return null

  const clip = (s: string): string => (s.length > CLIP ? s.slice(0, CLIP) + '…' : s)
  const blocks: string[] = []

  // ① user 层偏好（全量，上限 USER_MAX）
  const users = db.list('user').filter((r) => r.status === 'active')
  if (users.length > 0) {
    blocks.push(`【用户偏好（user 层）】\n${users.slice(0, USER_MAX).map((r) => `- ${clip(r.content)}`).join('\n')}`)
  }
  // ② 全局行为准则（rules 层，project 含"全局"且 importance≥2）
  const rules = db.list('rules').filter((r) => r.status === 'active' && r.importance >= 2 && r.project.split(',').map((p) => p.trim()).includes('全局'))
  if (rules.length > 0) {
    blocks.push(`【全局行为准则（rules 层）】\n${rules.slice(0, RULES_MAX).map((r) => `- ${clip(r.content)}`).join('\n')}`)
  }
  // ③ 高频经验（lesson 层按 hit_count 降序——被检索用得最多的经验最稳定）
  const lessons = db.list('lesson').filter((r) => r.status === 'active').sort((a, b) => (b.hit_count ?? 0) - (a.hit_count ?? 0))
  if (lessons.length > 0) {
    blocks.push(`【高频经验（lesson 层，按使用频次）】\n${lessons.slice(0, LESSON_MAX).map((r) => `- ${clip(r.content)}`).join('\n')}`)
  }

  if (blocks.length === 0) return null
  return {
    personaId: existing?.id,
    current: existing?.content ?? '',
    material: blocks.join('\n\n'),
  }
}
