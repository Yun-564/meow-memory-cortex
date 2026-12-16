// P1 语义联想检索单元测试：向量存取、余弦、RRF 融合、联想命中注入。
import assert from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const check = (name, cond, extra = '') => {
  if (!cond) throw new Error(`FAIL: ${name}${extra ? ` — ${extra}` : ''}`)
  console.log(`ok - ${name}`)
}

const lib = await import('../lib/index.js')
const { embed, embedRow, cosine, rrf, SEMANTIC_DEFAULTS } = lib

// ── embed / cosine ───────────────────────────────────────
{
  const a = embed('记忆库 记忆库 部署')
  const b = embed('记忆库 部署')
  // CJK 分词为相邻 bigram："记忆库" → 记忆/忆库，"部署" → 部署
  check('embed 词频正确（bigram 口径）', a['记忆'] === 2 && a['部署'] === 1, JSON.stringify(a))
  const self = cosine(a, embed('记忆库 记忆库 部署'))
  check('同文本余弦=1', Math.abs(self - 1) < 1e-9)
  const orth = cosine(embed('苹果香蕉'), embed('1234'))
  check('无交集余弦=0', orth === 0)
  const part = cosine(embed('记忆库 部署'), embed('记忆库 检索'))
  check('部分重叠余弦在 (0,1)', part > 0 && part < 1, `part=${part}`)
  const row = embedRow({ title: '标题', content: '正文内容', keywords: ['关键词'] })
  check('embedRow 拼接三面（bigram 口径）', '标题' in row && '正文' in row && '关键' in row, JSON.stringify(row))
}

// ── rrf ───────────────────────────────────────────────────
{
  const fused = rrf(['a', 'b'], ['b', 'a'], 60)
  check('RRF 对称双榜得分相等', Math.abs((fused.get('a') ?? 0) - (fused.get('b') ?? 0)) < 1e-9)
  const fa = fused.get('a') ?? 0
  check('RRF 双榜出现分高于单榜', fa > 1 / 61, `fa=${fa}`)
  const single = rrf(['x'], [], 60)
  check('单榜 RRF 分=1/(k+1)', Math.abs((single.get('x') ?? 0) - 1 / 61) < 1e-9)
}

// ── db 向量存取 ───────────────────────────────────────────
{
  const ws = mkdtempSync(join(tmpdir(), 'meow-sem-'))
  try {
    const db = lib.getDb(ws)
    const r1 = db.insert({ level: 'fact', content: '3081 端口是喵版 dsh 的入口' })
    const v1 = db.vecOf(r1.id)
    check('写入即算向量', v1 !== undefined && '3081' in (v1 ?? {}))
    const old = db.vecOf(r1.id)
    db.update('fact', r1.id, { content: '完全不相关的另一段话' })
    const v2 = db.vecOf(r1.id)
    check('内容更新重算向量', JSON.stringify(old) !== JSON.stringify(v2) && !('3081' in (v2 ?? {})))
    const map = db.vecMap()
    check('vecMap 全量可读', map instanceof Map && map.has(r1.id))
    lib.closeAllDbs()
  } finally {
    try {
      rmSync(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    } catch { /* Windows 句柄延迟释放：残留临时目录无害 */ }
  }
}

// ── 联想命中注入（buildHitInjection） ─────────────────────
{
  const ws = mkdtempSync(join(tmpdir(), 'meow-semhit-'))
  try {
    const db = lib.getDb(ws)
    // 关键词打不中（关键词与查询零重叠），但全文词面与查询相关的一条记忆（联想候选）。
    // keywordHitScore 匹配面=关键词列表，语义链路匹配面=全文向量——两者互补。
    const assoc = db.insert({ level: 'fact', content: '机器鱼缸的水温要保持稳定，过滤器每周清洗', keywords: ['水族箱', '养护'] })
    db.insert({ level: 'fact', content: '晚饭吃了面条', keywords: ['晚饭', '面条'] })
    const text = '我养的鱼最近不爱吃东西，是不是鱼缸环境出了问题？'
    const out = lib.buildHitInjection(db, ws, 's-sem-1', text, {
      hitTopK: 2,
      titleMax: 40,
      profileMax: 0,
      semantic: { ...SEMANTIC_DEFAULTS, enabled: true, topK: 1, minSim: 0.05 },
    }, '.dsh-meow')
    check('联想命中注入非空', out !== null && out.injectedIds.length > 0)
    check('联想注入包含词面相关的鱼缸记忆', out !== null && out.text.includes('鱼缸'))
    check('联想注入不包含面条记忆', out === null || !out.text.includes('面条'))
    // 关闭 semantic → 该候选进不来（关键词打不中）
    const off = lib.buildHitInjection(db, ws, 's-sem-2', text, {
      hitTopK: 2,
      titleMax: 40,
      profileMax: 0,
      semantic: { ...SEMANTIC_DEFAULTS, enabled: false, topK: 1, minSim: 0.05 },
    }, '.dsh-meow')
    check('关闭联想后不再注入', off === null || !off.text.includes('鱼缸'), JSON.stringify(off))
    // minSim 高 → 过滤掉
    const high = lib.buildHitInjection(db, ws, 's-sem-3', text, {
      hitTopK: 2,
      titleMax: 40,
      profileMax: 0,
      semantic: { ...SEMANTIC_DEFAULTS, enabled: true, topK: 1, minSim: 0.99 },
    }, '.dsh-meow')
    check('minSim 阈值过滤联想', high === null || !high.text.includes('鱼缸'))
    lib.closeAllDbs()
  } finally {
    try {
      rmSync(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    } catch { /* Windows 句柄延迟释放：残留临时目录无害 */ }
  }
}

// ── 稠密语义向量工具 + 稠密联想注入（本地 ONNX 路径） ──────
{
  const { denseVecToBase64, denseVecFromBase64, denseCosine, denseText } = lib
  const v = Float32Array.from([1, 0, 0])
  const back = denseVecFromBase64(denseVecToBase64(v))
  check('稠密向量 base64 往返一致', back !== null && back.length === 3 && back[0] === 1 && back[1] === 0)
  check('空/坏 base64 → null', denseVecFromBase64('') === null && denseVecFromBase64('xxx') === null)
  check('稠密余弦同向=1', Math.abs(denseCosine(v, Float32Array.from([2, 0, 0])) - 1) < 1e-6)
  check('稠密余弦正交=0', denseCosine(v, Float32Array.from([0, 1, 0])) === 0)
  check('稠密余弦长度不一致=0', denseCosine(v, Float32Array.from([1, 0])) === 0)
  check('denseText 拼三面', denseText({ title: 'T', content: 'C', keywords: ['K'] }) === 'T C K')
  check('SEMANTIC_DEFAULTS 稠密默认开', SEMANTIC_DEFAULTS.dense === true && SEMANTIC_DEFAULTS.denseMinSim > 0)
}
{
  const ws = mkdtempSync(join(tmpdir(), 'meow-densehit-'))
  try {
    const db = lib.getDb(ws)
    const assoc = db.insert({ level: 'fact', content: '完全不相关文本', keywords: ['zzz'] })
    db.insert({ level: 'fact', content: '另一条不相干', keywords: ['yyy'] })
    db.upsertDenseVec(assoc.id, Float32Array.from([1, 0, 0]))
    const text = '这个问题跟查询无关'
    const out = lib.buildHitInjection(db, ws, 's-dense-1', text, {
      hitTopK: 2,
      titleMax: 40,
      profileMax: 0,
      semantic: { ...SEMANTIC_DEFAULTS, enabled: true, topK: 1, denseMinSim: 0.5 },
      queryDense: Float32Array.from([1, 0, 0]),
    }, '.dsh-meow')
    check('稠密联想注入命中（无词面重叠）', out !== null && out.injectedIds.includes(assoc.id))
    const high = lib.buildHitInjection(db, ws, 's-dense-2', text, {
      hitTopK: 2,
      titleMax: 40,
      profileMax: 0,
      semantic: { ...SEMANTIC_DEFAULTS, enabled: true, topK: 1, denseMinSim: 0.99 },
      queryDense: Float32Array.from([0, 1, 0]),
    }, '.dsh-meow')
    check('稠密余弦阈值过滤', high === null || !high.injectedIds.includes(assoc.id))
    lib.closeAllDbs()
  } finally {
    try {
      rmSync(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    } catch { /* Windows 句柄延迟释放：残留临时目录无害 */ }
  }
}

console.log('semantic tests passed')
