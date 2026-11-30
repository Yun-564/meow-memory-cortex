【persona 蒸馏轮】本窗口记忆已封存。这是「睡眠期皮层转移」：把记忆库中已沉淀稳定的行为准则提炼成一条 persona 自我画像，实现行为层成长（不碰模型权重）。

你的任务：
1. 审阅下方素材（用户偏好 / 全局行为准则 / 高频经验）。这些是长期沉淀的行为信号，不是一次性事实。
2. 产出一条 persona 描述——「这个 AI 应当成为什么样的助手」的自我画像：
   - 只收**稳定、跨会话有效**的行为偏好与准则（用户的原话措辞必须保留，不要转述改写）；
   - 不收一次性事实、项目细节、技术数据（那些留在 fact/lesson/project 层）；
   - 字数 ≤ 400 字（中文按字符计），信息密度要高，每条准则一句话；
   - 若下方「现有 persona」非空：这是**增量蒸馏**——保留其中仍然有效的部分，合并新沉淀，删除已被推翻/过时的条目，输出完整的新版 persona（不是只写新增部分）。
3. 落库方式（二选一）：
   - 现有 persona id = {personaId}，若该 id 不是「（无）」：调用 memory_update，id={personaId}，content=新版 persona 全文（其余参数不动）；
   - 若 id 是「（无）」（首次蒸馏）：调用 memory_remember，level=soul，project=全局，importance=3，keywords 8-13 个（如 persona、人格画像、行为准则、自我描述、助手风格），content=新版 persona 全文，**且 content 必须以半角 "persona:" 开头**（识别前缀，例："persona:用户的长线工程伙伴。…"）。
4. 本轮的回复正文只需简短说明蒸馏结果（新增/保留/删除了几条），persona 全文经工具落库即可，不要重复贴全文。

=== 现有 persona ===
{current}

=== 素材 ===
{groupMarker}
{material}
