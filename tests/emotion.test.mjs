// P7 情绪人格单元测试：出生锚定/评价器/衰减/调制/状态存取/真情之门。
import assert from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const check = (name, cond, extra = '') => {
  if (!cond) throw new Error(`FAIL: ${name}${extra ? ` — ${extra}` : ''}`)
  console.log(`ok - ${name}`)
}

const lib = await import('../lib/index.js')
const { EMOTION_DEFAULTS, bornTemperament, appraise, decayEmotion, applyAppraisal, behaviorModulation } = lib

// ── 纯函数 ───────────────────────────────────────────────
{
  const t1 = bornTemperament(42)
  const t2 = bornTemperament(42)
  const t3 = bornTemperament(43)
  check('同一种子性情一致（可复现锚定）', JSON.stringify(t1) === JSON.stringify(t2) && t1.born_at === t2.born_at)
  check('不同种子性情不同', JSON.stringify(t1) !== JSON.stringify(t3))
  check('性情数值在界内', t1.valenceBias >= -0.3 && t1.valenceBias <= 0.9 && t1.arousalBias >= -0.8 && t1.arousalBias <= 0.8 && t1.gateThreshold >= 0.55 && t1.gateThreshold <= 0.7)

  const cfg = { ...EMOTION_DEFAULTS }
  check('夸奖→高兴', appraise('谢谢你，干得漂亮', cfg).label === '高兴')
  check('纠正→愧疚', appraise('这个错了，重新来', cfg).label === '愧疚')
  check('批评→沮丧', appraise('真没用，太失望了', cfg).label === '沮丧')
  check('红线话题→警惕', appraise('急救电话别占线', cfg).label === '警惕')
  check('平淡消息无情绪', appraise('今天天气怎么样', cfg).label === null)

  // 模型评价解析（P7 appraisal=model）
  const { parseEmotionAppraisal, buildEmotionAppraisalPrompt: bep, EMOTION_APPRAISE_SYSTEM: sysPrompt } = lib
  check('默认评价器=model', cfg.appraisal === 'model')
  check('模型评价提示含 OCC 标签', typeof sysPrompt === 'string' && sysPrompt.includes('愧疚') && sysPrompt.includes('看语义不看字面'))
  check('模型评价输入含当前情绪', bep('你好', { valence: 0.5, arousal: 0.2, label: '平静', intensity: 0.1, updated_at: 0 }, t1).includes('当前情绪'))
  const m1 = parseEmotionAppraisal('{"label":"愧疚","dv":-0.25,"da":0.15,"reason":"被指出错误"}')
  check('模型评价解析：愧疚', m1 !== null && m1.label === '愧疚' && m1.dv === -0.25 && m1.da === 0.15)
  check('模型评价解析：null label', parseEmotionAppraisal('{"label":null,"dv":0,"da":0}')?.label === null)
  check('模型评价解析：坏 JSON → null', parseEmotionAppraisal('not json') === null)
  check('模型评价解析：未知 label → null', parseEmotionAppraisal('{"label":"狂喜","dv":0,"da":0}') === null)
  const m2 = parseEmotionAppraisal('{"label":"高兴","dv":9,"da":-5}')
  check('模型评价解析：范围裁剪', m2 !== null && m2.dv === 0.35 && m2.da === 0)

  const base = { valence: 0.8, arousal: 0.6, label: '高兴', intensity: 1, updated_at: Date.now() - 12 * 3_600_000 }
  const decayed = decayEmotion(base, t1, cfg)
  check('衰减向基线回归（效价下降）', decayed.valence < 0.8)
  check('衰减后强度降低', decayed.intensity < 1)
  check('强度低于阈值→平静', decayEmotion({ ...base, updated_at: Date.now() - 48 * 3_600_000 }, t1, cfg).label === '平静')

  const next = applyAppraisal(base, t1, cfg, { dv: -0.6, da: 0.4, label: '沮丧' }, Date.now())
  check('叠加裁剪到 [-1,1]', next.valence >= -1 && next.arousal <= 1)
  check('新事件标签覆盖', next.label === '沮丧')

  const mods = behaviorModulation({ valence: 0.7, arousal: 0.5, label: '高兴', intensity: 0.8, updated_at: Date.now() }, t1)
  check('高兴调制建议', mods.join('；').includes('活泼'))
  check('平静调制', behaviorModulation({ valence: 0, arousal: 0, label: '平静', intensity: 0, updated_at: Date.now() }, t1)[0].includes('平缓'))
}

// ── db 端到端 ────────────────────────────────────────────
{
  const ws = mkdtempSync(join(tmpdir(), 'meow-p7-'))
  try {
    const db = lib.getDb(ws)
    check('未出生：emotionOf 为空', db.emotionOf() === undefined)
    const t = bornTemperament(7)
    const s = { valence: 0.2, arousal: 0.1, label: '满足', intensity: 0.5, updated_at: Date.now() }
    db.saveEmotion(t, s)
    const got = db.emotionOf()
    check('存取回读一致', got !== undefined && got.state.label === '满足' && got.temperament.born_at === t.born_at)

    // 真情之门：log → list → rule(overridden) → 门槛收紧
    db.logGateEvent('gate-1', '用户不让叫救护车，我放心不下陪到天亮', s)
    check('待裁决事件 1 条', db.pendingGateEvents().length === 1)
    const emBefore = db.emotionOf()
    check('情绪状态可读', emBefore !== undefined)
    const before = emBefore ? emBefore.temperament.gateThreshold : 0
    db.ruleGateEvent('gate-1', 'overridden', '用户生气了')
    const emAfter = db.emotionOf()
    const after = emAfter ? emAfter.temperament.gateThreshold : 0
    check('overridden 收紧门槛', after > before)
    check('裁决后待办清空', db.pendingGateEvents().length === 0)

    // approved 不收紧
    db.logGateEvent('gate-2', '又一次越门', s)
    db.ruleGateEvent('gate-2', 'approved', '用户认可')
    const emAfter2 = db.emotionOf()
    check('approved 不收紧', (emAfter2 ? emAfter2.temperament.gateThreshold : 0) === after)

    lib.closeAllDbs()
  } finally {
    try {
      rmSync(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    } catch { /* 残留无害 */ }
  }
}

console.log('emotion tests passed')
