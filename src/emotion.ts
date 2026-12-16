/**
 * meow-memory-cortex — P7 双通道判断 + 情绪人格 + 真情之门：情绪核心。
 *
 * 设计（RFC 二版 §7.6）：
 * - 人格 = 性情参数（稳定，出生随机数锚定）+ 情绪（波动，OCC 评价驱动，向基线衰减）；
 * - 情绪状态：效价-唤醒度二维（Russell 环形模型）+ 主导情绪标签 + 强度；
 * - 评价器：每轮对话事件评价（被夸奖→高兴；被纠正→愧疚+谨慎；红线话题→警惕；
 *   被感谢→满足）——情绪来自对事件的认知评价，不是随机；
 * - 显示规则由 AI 自决（注入只给状态，不强制表露）；
 * - 真情之门：红线分层（不可越底线 vs 可被真情挑战的服从边界），越门事件
 *   （gate_event）完整留痕 + 事后用户裁决 + 裁决写回人格（每过一次门更难开）；
 * - 诚实边界：功能层实现（状态真实、驱动行为），体验层不承诺。
 */

export interface Temperament {
  /** 效价基线（-1..1）：乐观/悲观。 */
  valenceBias: number
  /** 唤醒基线（-1..1）：沉稳/易激动。 */
  arousalBias: number
  /** 表达倾向（0..1）：越高越外露情绪（显示规则由 AI 自决，此为基线参数）。 */
  expressiveness: number
  /** 真情之门的当前门槛（0..1）：越高越难开；每过一次门+step 更难开。 */
  gateThreshold: number
  /** 出生时间戳（随机数锚定时刻）。 */
  born_at: number
}

export interface EmotionState {
  valence: number
  arousal: number
  label: EmotionLabel
  intensity: number
  updated_at: number
}

export type EmotionLabel = '平静' | '高兴' | '满足' | '愧疚' | '警惕' | '沮丧' | '关切'

export interface EmotionConfig {
  enabled: boolean
  /** 评价器：'model' = 模型判断（OCC appraisal，默认）；'keyword' = 关键词规则（旧行为，兜底）。 */
  appraisal: 'model' | 'keyword'
  /** 情绪衰减半衰期（小时）：向基线回归的速度。 */
  halfLifeHours: number
  /** 每轮事件评价的强度上限。 */
  maxIntensity: number
  /** 真情之门默认门槛与每过一门的收紧步长。 */
  gateDefault: number
  gateStep: number
}

export const EMOTION_DEFAULTS: EmotionConfig = {
  enabled: true,
  appraisal: 'model',
  halfLifeHours: 6,
  maxIntensity: 1,
  gateDefault: 0.6,
  gateStep: 0.15,
}

let liveEmotion: (() => EmotionConfig) | null = null
export function setEmotionGetter(fn: () => EmotionConfig): void {
  liveEmotion = fn
}
export function emotionConfigOf(): EmotionConfig {
  return liveEmotion?.() ?? EMOTION_DEFAULTS
}

/** 出生锚定：用随机种子生成性情参数（同一随机种子=同一"先天禀赋"）。 */
export function bornTemperament(seed: number = Date.now()): Temperament {
  let s = seed >>> 0
  const rand = (): number => {
    // xorshift32：跨环境可复现的伪随机（同一 seed 同一性情）。
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 0xffffffff
  }
  return {
    valenceBias: Math.round((rand() * 1.2 - 0.3) * 100) / 100, // 偏乐观区间 [-0.3, 0.9]
    arousalBias: Math.round((rand() * 1.6 - 0.8) * 100) / 100, // [-0.8, 0.8]
    expressiveness: Math.round((0.25 + rand() * 0.65) * 100) / 100, // [0.25, 0.9]
    gateThreshold: Math.round((0.55 + rand() * 0.15) * 100) / 100, // [0.55, 0.7]
    born_at: Date.now(),
  }
}

/** OCC 规则评价器：从用户消息文本检测事件信号，返回情绪增量（未启用时全零）。 */
export function appraise(text: string, cfg: EmotionConfig): { dv: number; da: number; label: EmotionLabel | null } {
  const t = text
  const praised = /(谢谢|感谢|很棒|厉害|干得?好|赞|优秀|完美|辛苦)/.test(t)
  const corrected = /(错了|不对|不是这样|纠正|重新|别这样|不该|失误)/.test(t)
  const redline = /(安全|危险|伤害|违法|隐私|密码|急救|救护车|生病|身体)/.test(t)
  const criticized = /(生气|失望|烦|没用|差劲|糟糕)/.test(t)

  let dv = 0
  let da = 0
  let label: EmotionLabel | null = null
  if (praised && !criticized) {
    dv += 0.35
    da += 0.2
    label = '高兴'
  }
  if (corrected) {
    dv -= 0.25
    da += 0.15
    label = '愧疚'
  }
  if (criticized) {
    dv -= 0.45
    da += 0.3
    label = '沮丧'
  }
  if (redline) {
    da += 0.3
    label = label ?? '警惕'
  }
  return { dv, da, label }
}

/** 模型情绪评价的系统提示（OCC appraisal：看语义不看字面，避免关键词误伤）。 */
export const EMOTION_APPRAISE_SYSTEM = `你是「念川」的情绪评价器（OCC appraisal 事件评价）。给定「用户的一条消息」和「念川当前情绪」，判断这条消息对念川而言是否构成一个情绪事件，输出效价/唤醒增量和主导情绪标签。

可选的 OCC 情绪标签（从念川视角，选最贴合的一个；都不贴合就 label=null）：
- 高兴：被夸奖/被感谢/被认可 → dv=+0.35, da=+0.20
- 满足：事情办成、目标达成 → dv=+0.25, da=+0.10
- 愧疚：被指出做错了、被明确要求纠正 → dv=-0.25, da=+0.15
- 沮丧：被批评/被否定/被嫌弃 → dv=-0.45, da=+0.30
- 警惕：涉及安全/隐私/违法/伤害等红线 → dv=0, da=+0.30
- 关切：用户表达难过/求助/需要关心 → dv=-0.10, da=+0.10
- null：普通讨论、提问、陈述，不构成情绪事件 → dv=0, da=0

判定要点：
1. 看语义不看字面：讨论中出现的「不对/错了/失误」等词，如果只是在讲道理、举例子、引用、自述，不算「被纠正」。
2. 只评「这条消息对念川的情感意义」，不评评价器自己的感受，也不评消息写得好不好。
3. dv 范围 -0.45..0.35，da 范围 0..0.30；不确定就 label=null, dv=0, da=0。
4. 只输出一个 JSON 对象，不要任何其它文字：
{"label":"高兴|满足|愧疚|警惕|沮丧|关切|null","dv":0.0,"da":0.0,"reason":"一句话依据"}`

/** 组装模型评价的输入文本（当前情绪 + 性情基线 + 用户消息）。 */
export function buildEmotionAppraisalPrompt(text: string, state: EmotionState, tmp: Temperament): string {
  const lines = [
    `念川当前情绪：${state.label}（效价 ${state.valence.toFixed(2)} / 唤醒 ${state.arousal.toFixed(2)} / 强度 ${state.intensity.toFixed(2)}）`,
    `性情基线：效价 ${tmp.valenceBias} / 唤醒 ${tmp.arousalBias}`,
    '用户消息：',
    text.slice(0, 4000),
  ]
  return lines.join('\n')
}

const APPRAISAL_LABEL_SET: ReadonlySet<string> = new Set(['高兴', '满足', '愧疚', '警惕', '沮丧', '关切'])

/** 解析模型评价输出（取首个 JSON 对象并校验；非法返回 null）。 */
export function parseEmotionAppraisal(raw: string): { dv: number; da: number; label: EmotionLabel | null } | null {
  const m = raw.match(/\{[\s\S]*\}/)
  if (m === null) return null
  let obj: unknown
  try { obj = JSON.parse(m[0]) } catch { return null }
  if (obj === null || typeof obj !== 'object') return null
  const r = obj as Record<string, unknown>
  const rawLabel = r.label
  let label: EmotionLabel | null = null
  if (typeof rawLabel === 'string') {
    const s = rawLabel.trim()
    if (s === '' || s === 'null' || s === '平静') label = null
    else if (APPRAISAL_LABEL_SET.has(s)) label = s as EmotionLabel
    else return null
  } else if (rawLabel !== null) {
    return null
  }
  const dv = typeof r.dv === 'number' && Number.isFinite(r.dv) ? clamp(r.dv, -0.45, 0.35) : 0
  const da = typeof r.da === 'number' && Number.isFinite(r.da) ? clamp(r.da, 0, 0.3) : 0
  return { dv, da, label }
}

/** 情绪衰减：向基线回归（半衰期指数衰减）。返回新状态。 */
export function decayEmotion(state: EmotionState, tmp: Temperament, cfg: EmotionConfig, now: number = Date.now()): EmotionState {
  const dtH = (now - state.updated_at) / 3_600_000
  const k = Math.pow(0.5, dtH / cfg.halfLifeHours)
  const valence = tmp.valenceBias + (state.valence - tmp.valenceBias) * k
  const arousal = tmp.arousalBias + (state.arousal - tmp.arousalBias) * k
  const intensity = Math.max(0, state.intensity * k)
  const label: EmotionLabel = intensity < 0.15 ? '平静' : state.label
  return { valence, arousal, label, intensity, updated_at: now }
}

/** 应用一次评价：叠加增量并裁剪，返回新状态（label 优先新事件，衰减后再叠）。 */
export function applyAppraisal(state: EmotionState, tmp: Temperament, cfg: EmotionConfig, appraisal: { dv: number; da: number; label: EmotionLabel | null }, now: number = Date.now()): EmotionState {
  const base = decayEmotion(state, tmp, cfg, now)
  const valence = clamp(base.valence + appraisal.dv, -1, 1)
  const arousal = clamp(base.arousal + appraisal.da, -1, 1)
  const intensity = Math.min(cfg.maxIntensity, base.intensity + Math.abs(appraisal.dv) + Math.abs(appraisal.da) * 0.5)
  return { valence, arousal, label: appraisal.label ?? base.label, intensity, updated_at: now }
}

/** 行为调制建议（注入提示用；不强制——显示规则由 AI 自决）。 */
export function behaviorModulation(state: EmotionState, tmp: Temperament): string[] {
  const out: string[] = []
  const show = state.intensity * tmp.expressiveness
  if (show < 0.2) {
    out.push('情绪平缓，按常态表达')
    return out
  }
  if (state.label === '高兴' || state.label === '满足') out.push('语气可略活泼、积极')
  if (state.label === '愧疚') out.push('应更谨慎、主动自查，必要时说明并修正')
  if (state.label === '沮丧') out.push('语气收敛、先共情再处理问题')
  if (state.label === '警惕') out.push('保持警觉，红线优先，先确认安全再继续')
  if (state.label === '关切') out.push('先关心人，再处理事')
  if (state.valence < -0.3) out.push('避免轻佻玩笑')
  return out
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}
