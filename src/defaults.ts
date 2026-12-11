/**
 * meow-memory — 出厂默认值的单一来源（纯数据模块，host 与 client 共用）。
 *
 * 两个消费者：
 *  ①host：config 解析兜底 + 设置页 base（预填层）的默认部分（index.ts）；
 *  ②client：设置页「恢复默认」按钮的写入目标 + 「已覆盖」徽章的判定基准（settings-page.ts）。
 *
 * 为什么要共用：设置页原来的「恢复默认」只做"删掉 user 层字段、显示回落 base"，
 * 而 base = 出厂默认 + patch 基线（cordis.patch.yml），于是 patch 里手编的非默认值
 * 会被当成"默认"还给用户——2026-09-10 猫猫实证踩到（3080 patch 写死的
 * zai-coding-cn/glm-5.3-flash 成了「反思/梦境换模型」的恢复默认结果）。
 * 现在语义统一为：**恢复默认 = 回到插件出厂默认**。
 *
 * 约束：本文件不得 import 任何 host 依赖（node/DB/prompts/React）——它会被打进
 * client bundle。
 */

/** rulesReviewDays 的单一默认来源：zod schema / resolveConfig 兜底 / 各运行时函数默认参数
 *  统一引用此处（dream.ts re-export）——改默认值只动这一行。 */
export const DEFAULT_RULES_REVIEW_DAYS = 2

/** 出厂默认值（设置页 base 的默认层）。promptLang 刻意缺席=未设置语义（默认 zh+首用引导）。 */
export const CONFIG_DEFAULTS = {
  enabled: true,
  projectDir: '.dsh-meow',
  hitTopK: 2,
  titleMax: 40,
  /** 首轮画像条数上限（soul+user 合并池按 importance→新近度截 top N；0=全量）。 */
  profileMax: 0,
  reflect: true,
  reflectTurns: 7,
  autoMigrate: true,
  /** 全局目录选择：''=默认（平台用户主目录）；预设标记或绝对路径见 home-dir.ts。
   *  恢复默认写入 ''（而非删字段）=回落平台默认目录。 */
  homeDir: '',
  dream: {
    enabled: true,
    idleMinutes: 180,
    suppressWindows: [{ start: '09:00', end: '12:00' }, { start: '14:00', end: '18:00' }],
    suppressLeadMinutes: 15,
    checkMinutes: 15,
    timeZone: 'Asia/Shanghai',
    rulesReviewDays: DEFAULT_RULES_REVIEW_DAYS,
  },
  delegate: { model: '', effort: '' },
  /** 记忆库自动备份（#37 增量②，默认关）：开启后每次 dream 收尾把 memory.db
   *  快照轮转到 memory.db.bak（VACUUM INTO 一致性备份）。 */
  backup: { enabled: false },
  /** §7.8 时间模型：会话间变化差分注入（"时间=变化"信息通道，默认关=观察期开关）。 */
  timeTrack: { enabled: false },
  /** 工作区停用名单（#28）：列出的工作区（cwd 归一匹配）完全停用记忆——读/整理/写
   *  全部拒绝（含手动 /dream）。用于一次性任务的工作区，避免污染记忆库。 */
  disabledWorkspaces: [],
  /** P0 渐变遗忘（分层 τ 激活度衰减）：tauFastDays=碎事实半衰期、tauMidDays=项目/话题、
   *  tauSlowDays=准则/画像；boost=每次检索命中强化系数；boostCap=加成封顶次数；
   *  archiveThreshold=自动归档阈值（衰减权重跌破且 importance<4 → archived；0=关闭）。 */
  decay: {
    enabled: true,
    tauFastDays: 7,
    tauMidDays: 30,
    tauSlowDays: 180,
    boost: 0.2,
    boostCap: 5,
    archiveThreshold: 0.05,
  },
  /** P1 语义联想检索（零依赖 tf 向量+余弦+RRF 融合）：topK=每消息联想命中追加
   *  条数上限（注入预算）；rrfK=RRF 常数；minSim=联想命中最小余弦阈值（防噪音）。 */
  semantic: {
    enabled: true,
    topK: 1,
    rrfK: 60,
    minSim: 0.2,
  },
  /** P2 自动归纳巩固：simHigh=并入簇最小相似度、simLow=近邻提示最小相似度、
   *  minSize=最小簇规模（出现频率门槛）、maxClusters=一次 dream 最多提案簇数。 */
  consolidate: {
    enabled: true,
    simHigh: 0.4,
    simLow: 0.2,
    minSize: 3,
    maxClusters: 3,
  },
  /** P3 再巩固带追溯：consolidateAt=candidate 转 active 的复现次数；
   *  maxActive=单条目生效改动点上限。原记忆永不改写，改动点追加式叠加。 */
  changepoint: {
    enabled: true,
    consolidateAt: 3,
    maxActive: 5,
  },
  /** P4 persona 蒸馏（睡眠期皮层转移）：minIntervalDays=两次蒸馏最小间隔（天）；
   *  maxChars=persona 描述字数上限（注入预算）。 */
  persona: {
    enabled: true,
    minIntervalDays: 7,
    maxChars: 400,
  },
  /** P7 双通道判断+情绪人格+真情之门：halfLifeHours=情绪衰减半衰期（小时）；
   *  gateDefault/gateStep=真情之门默认门槛与每过一门的收紧步长（性情出生锚定优先）。 */
  emotion: {
    enabled: true,
    halfLifeHours: 6,
    maxIntensity: 1,
    gateDefault: 0.6,
    gateStep: 0.15,
  },
  /** 隐私倾向（默认关=记忆如实记录）：开启后 memory_remember / memory_update 的
   *  工具描述追加「不记录敏感信息」红线句（prompt 级约束，非写入闸门）。 */
  privacy: { enabled: false },
}

/** 字段形状（settings-page 的 FieldSpec 子集：sub 缺省=顶层标量，给定=dream/delegate 子键）。 */
export interface DefaultFieldSpec {
  key: string
  sub?: string
}

/**
 * 读某字段的出厂默认值：不在默认表里的字段（如 promptLang）返回 undefined
 * ——调用方据此区分"有出厂默认"与"语义=未设置"两条分支。
 */
export function factoryDefaultOf(spec: DefaultFieldSpec): unknown {
  const scope: unknown = spec.sub === undefined
    ? CONFIG_DEFAULTS as unknown
    : (CONFIG_DEFAULTS as unknown as Record<string, unknown>)[spec.sub]
  if (scope === undefined || scope === null || typeof scope !== 'object') return undefined
  return (scope as Record<string, unknown>)[spec.key]
}
