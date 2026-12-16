/**
 * meow-memory-cortex — P1 稠密语义向量（本地 ONNX · bge-small-zh-v1.5，2026-12-16）。
 *
 * 原有 vector.ts 的 embed() 是 bigram 词频向量（零依赖近似：同义不同词召回不了）。
 * 本模块用 @huggingface/transformers（transformers.js）+ onnxruntime-node 在本地跑
 * bge-small-zh-v1.5（512 维，CLS pooling，L2 归一化）——真正的语义空间。
 *
 * 设计要点：
 * - 可选依赖：模型没装 / 加载失败 / 调用抛错 → 返回 null，上层自动回退词频向量
 *   （旧行为零影响）；不写任何必须成功的路径。
 * - 模型预置在 `<plugin>/models/bge-small-zh-v1.5/`（从 hf-mirror 下载，离线可用）；
 *   可通过 config `semantic.denseModelDir` 换目录。
 * - 向量存 dense_vec 表（base64 Float32Array），和 vec 表（词频）互不干扰。
 * - 懒加载：第一次用的时候才 import transformers（不拖慢插件启动）。
 */

import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** 稠密向量：L2 归一化的 Float32Array（cosine = 点积）。 */
export type DenseVec = Float32Array

export interface DenseEmbedder {
  dim: number
  embed(texts: string[]): Promise<DenseVec[]>
}

let cached: DenseEmbedder | null = null
let loading: Promise<DenseEmbedder | null> | null = null
let loadingDir = ''

/** 默认模型目录：`<plugin>/models/bge-small-zh-v1.5`（lib/ 的上一级的上一级）。 */
export function defaultDenseModelDir(): string {
  try {
    const here = fileURLToPath(import.meta.url)
    return join(here, '..', '..', 'models', 'bge-small-zh-v1.5')
  } catch {
    return ''
  }
}

function resolveModelDir(modelDir?: string): string {
  const custom = typeof modelDir === 'string' ? modelDir.trim() : ''
  return custom !== '' ? custom : defaultDenseModelDir()
}

/** 读模型 config 的 hidden_size（只用于报告维度；失败返回 0）。 */
function modelDim(modelDir: string): number {
  try {
    const cfg = JSON.parse(readFileSync(join(modelDir, 'config.json'), 'utf8')) as { hidden_size?: unknown }
    return typeof cfg.hidden_size === 'number' ? cfg.hidden_size : 0
  } catch {
    return 0
  }
}

async function loadEmbedder(modelDir: string): Promise<DenseEmbedder | null> {
  try {
    if (!existsSync(join(modelDir, 'config.json')) || !existsSync(join(modelDir, 'onnx'))) return null
    const mod = (await import('@huggingface/transformers')) as unknown as {
      env: Record<string, unknown>
      pipeline: (task: string, model: string, opts?: Record<string, unknown>) => Promise<unknown>
    }
    const env = mod.env
    env.allowRemoteModels = false
    env.allowLocalModels = true
    env.localModelPath = dirname(modelDir)
    const extractor = await mod.pipeline('feature-extraction', basename(modelDir), { dtype: 'q8' })
    const dim = modelDim(modelDir)
    const embed = async (texts: string[]): Promise<DenseVec[]> => {
      const out = (await (extractor as (t: unknown, o: unknown) => Promise<{ tolist(): number[][] }>)(texts, {
        pooling: 'cls',
        normalize: true,
      })).tolist()
      return out.map((row) => Float32Array.from(row))
    }
    return { dim, embed }
  } catch {
    return null
  }
}

/** 取（必要时加载）稠密 embedding；模型不可用返回 null（上层回退词频向量）。 */
export async function getDenseEmbedder(modelDir?: string): Promise<DenseEmbedder | null> {
  if (cached !== null) return cached
  const dir = resolveModelDir(modelDir)
  if (loading !== null && loadingDir === dir) return loading
  loadingDir = dir
  loading = loadEmbedder(dir).then((e) => {
    cached = e
    return e
  })
  return loading
}

/** 预热（apply 时 fire-and-forget，让第一条消息不用等模型加载）。 */
export function warmDenseEmbedder(modelDir?: string): void {
  void getDenseEmbedder(modelDir)
}

/** 单条查询向量；失败/模型缺失返回 null。 */
export async function denseEmbedOne(text: string, modelDir?: string): Promise<DenseVec | null> {
  const e = await getDenseEmbedder(modelDir)
  if (e === null) return null
  try {
    const [v] = await e.embed([text.slice(0, 2000)])
    return v ?? null
  } catch {
    return null
  }
}

/** 批量向量；失败/模型缺失返回 null。 */
export async function denseEmbedMany(texts: string[], modelDir?: string): Promise<DenseVec[] | null> {
  if (texts.length === 0) return []
  const e = await getDenseEmbedder(modelDir)
  if (e === null) return null
  try {
    return await e.embed(texts.map((t) => t.slice(0, 2000)))
  } catch {
    return null
  }
}

/** 记忆条目 → 嵌入文本（title + content + keywords，与词频口径一致）。 */
export function denseText(r: { title?: string | null; content: string; keywords?: string[] }): string {
  return [r.title ?? '', r.content, ...(r.keywords ?? [])].join(' ')
}

/** Float32Array → base64（存 dense_vec 表）。 */
export function denseVecToBase64(v: Float32Array): string {
  return Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64')
}

/** base64 → Float32Array（坏数据返回 null）。 */
export function denseVecFromBase64(b64: string): Float32Array | null {
  try {
    const buf = Buffer.from(b64, 'base64')
    if (buf.byteLength === 0 || buf.byteLength % 4 !== 0) return null
    const ab = new ArrayBuffer(buf.byteLength)
    new Uint8Array(ab).set(buf)
    return new Float32Array(ab)
  } catch {
    return null
  }
}

/** 稠密余弦相似度（0=无关，1=同向；长度不一致或零向量返回 0）。 */
export function denseCosine(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length || a.length === 0) return 0
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i++) {
    const x = a[i]
    const y = b[i]
    dot += x * y
    na += x * x
    nb += y * y
  }
  if (na === 0 || nb === 0) return 0
  return dot / Math.sqrt(na * nb)
}
