/**
 * meow-memory-cortex — P6 树状关联：显式关联边。
 *
 * 设计（RFC 二版 §7.5）：
 * - 树 = 抽象层（道理/概念/解法，存 rules/topic）+ 通用部分（≥3 次相似记忆提炼
 *   的骨架，存 rules/topic）+ 树枝（每次场景记忆 = 通用部分 + 增删改差异，存
 *   fact/lesson）；树由关联边表织成，不新增存储层。
 * - 关联边把"每次现算的相似度"沉淀为"存出来的路径"，联想从计算变记忆。
 * - 变体推理=现场推理（检索抽象层/通用部分注入 + 模型现场推理），不做树遍历工具。
 * - 差异表达：diff=树枝相对通用部分的增删改描述（文本，追加式、可追溯）。
 */

export type LinkKind = 'abstract' | 'generalize' | 'instance' | 'variant' | 'related'

export interface Link {
  /** 源条目 id（from=抽象层/通用部分）。 */
  from_id: string
  /** 目标条目 id（to=实例/树枝）。 */
  to_id: string
  kind: LinkKind
  /** 差异表达：树枝相对通用部分的增删改（文本；为空=无差异）。 */
  diff: string
  created_at: number
  updated_at: number
}

export const LINK_KINDS: readonly LinkKind[] = ['abstract', 'generalize', 'instance', 'variant', 'related']

/** kind 语义（供工具描述与提示文案）。 */
export const LINK_KIND_CN: Record<LinkKind, string> = {
  abstract: '抽象（整棵树升华出的道理/概念/解法）',
  generalize: '通用（从≥3条相似记忆提炼的通用部分）',
  instance: '实例（树枝：通用部分的一次场景记忆）',
  variant: '变体（树枝：带增删改差异的场景记忆）',
  related: '相关（弱关联）',
}
