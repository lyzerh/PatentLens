# PatentLens — 企业专利管理与技术研究辅助系统

[![Public CI](https://github.com/lyzerh/PatentLens/actions/workflows/ci.yml/badge.svg)](https://github.com/lyzerh/PatentLens/actions/workflows/ci.yml)

[在线交互演示（Synthetic）](https://lyzerh.github.io/PatentLens/) · [最新 Release](https://github.com/lyzerh/PatentLens/releases/latest) · [安全说明](SECURITY.md) · [引用格式](CITATION.cff) · [中文](#中文) | [English](#english)

## 中文

PatentLens 是面向企业知识产权专员和研发协作者的**本机研究原型**。它帮助团队登记收到的文献，保留来源及更正履历，整理技术标签、逐字引文和研究备注；需要时可选用免费规则或受控付费模型生成技术特征候选。**基本管理与人工研究无需 AI。**

> **在线体验：** [打开 GitHub Pages 交互式演示](https://lyzerh.github.io/PatentLens/)。该演示仅使用 Synthetic 样本并保存在当前浏览器本地，不连接 Node.js 后端、不提供真实专利登记、EPO 导入或 Grok 调用；完整功能请按下方步骤在本地启动 Node.js 服务。

**[图文用户指南：按企业场景操作](docs/user-guide/README.md)** · [能力与限制](docs/user-guide/capabilities.md) · [端到端研究示例与导出样本](examples/smart-terminal-research/README.md)

![PatentLens 工作台界面预览](examples/smart-terminal-research/screenshots/workspace.png)

### 解决什么问题

研发提出“找出已有散热方案并说明区别”时，IP 专员需要核对公开号、整理来源、阅读权利要求、保存差异和证据，并在下次讨论时恢复研究。PatentLens 集中这些小规模专题资料，减少重复整理；技术解释仍需人员核验。它不等于完整企业 IPMS 或全球检索系统。

| 企业场景 | 实际产出 | 入口 |
| --- | --- | --- |
| 收到一批专利资料 | 去重登记、当前元数据、原值与更正履历 | `/patent-library` |
| 了解一项技术方案 | Claim 1 原文、可选机器候选要素／限定／关系及证据 | `/patent-features` |
| 整理散热等专题 | 登记记录筛选；已有解析记录的技术字段检索 | `/patent-library`、`/patent-repository` |
| 向研发说明两篇专利区别 | 人工差异与双方逐字引文；可选机器候选对应 | `/patent-compare` |
| 持续研究与分享 | 保存文献、备注、所选版本，导出 Markdown／JSON | 研究集合 |

### 已支持的工作与边界

- **登记：** CSV／JSON 导入提交的字段，EPO XML 可在线读取。按公开号去重；标题、申请人、日期等允许字段可带原因更正，保留原值与履历。可添加自填人工标签。
- **检索：** `/patent-search` 用于原始在线检索和粘贴文本测试，**粘贴不等于登记**；`/patent-library` 查已登记记录；特征库只查已有解析记录，区分原文候选命中与结构化字段命中。
- **研究：** 无技术特征记录仍能人工比较已登记文献、保存双侧原文引文。免费 Rules 和可选 Grok 生成的是机器候选，证据定位通过不证明技术解释正确。
- **集合：** 保存人工研究或选定版本的特征记录，刷新后继续编辑并导出。集合不是企业权属资产台账。
- **统计与高级实验：** `/pilot` 按明确口径统计文献、年份、申请人和法域；技术领域分布只计已确认分类。AI 分类、模型对照和价值验证属于旧版高级实验，未成为主研究流程的审核结论。

### 典型业务场景

知识产权专员可在资料库找到两篇已登记专利，阅读各自 Claim 1；如已有 Rules 解析记录，可查看技术要素、限定和逐字证据，再进入双栏比较。将经人工核对的差异与双方引文保存到研究集合，随后导出 Markdown 或 JSON。公开演示使用下述 Synthetic 样本；实际专利的机器候选仍须专业复核。

### 无 Key 快速演示

需要 Node.js 24+ 和 npm。在干净克隆运行：

```bash
npm ci
npm run demo:portfolio
```

打开[工作台](http://127.0.0.1:4323/workspace)。在[专利资料库](http://127.0.0.1:4323/patent-library)导入[三篇合成登记样本](docs/user-guide/demo-registry.json)，可按[指南](docs/user-guide/README.md)完成人工研究。要体验免费解析，在[特征库](http://127.0.0.1:4323/patent-repository)选择 EP9000001A1，预览并运行 Rules 批量入库，再查看技术特征。**EP9000001A1–EP9000004A1 及 EPO 格式链接均为 Synthetic／mock 占位，不是真实专利来源。**不要把样本导入私人登记册。演示无需 EPO 网络或 xAI Key。

### 研究协议、方法论与验证状态

为方便企业技术评审与学术同行核查，下表汇总了当前仓库已沉淀的协议文档、样本范围与明确未宣称的验证边界：

| 维度 | 当前状态与边界 | 参考文档 / 产出 |
| --- | --- | --- |
| 特征 Schema 与对比规范 | v1 确定性 Schema + 原文逐字引文校验；不宣称语义等同 | [Feature Schema](docs/v0.8.0/patent-feature-v1.md) · [特征库设计](docs/v0.8.0/patent-repository-v1.md) · [比较设计](docs/v0.8.0/patent-comparison-v1.md) |
| 标注协议与证据标准 | 已定义 Gold 标注流程、证据定位规范与分类体系；独立核实的 **Verified Gold 仍为 0** | [Gold 标注协议](docs/v0.7.0/gold-annotation-protocol.md) · [证据标准](docs/v0.7.0/evidence-standard.md) · [评测设计](docs/v0.7.0/benchmark-design.md) · [分类体系](docs/v0.7.0/taxonomy-v2.md) |
| 数据与可复现示例 | 公开仓仅含合成样本、23 篇专题公开号清单与端到端示例导出（不含真实专利全文） | [端到端示例](examples/smart-terminal-research/README.md) · [23 篇来源清单](samples/thermal-23-manifest.json) |
| 自动化验证与安全边界 | 公开 CI 运行 TypeScript 类型检查 + 203 项无外网测试；本机服务限 loopback + CSRF | [安全策略](SECURITY.md) · [人工审核试点](docs/v0.7.0/human-annotation-pilot.md) |

### 产品边界

机器候选的格式与引文位置检查不证明语义正确；候选对齐不证明技术等同。系统不提供侵权、FTO、有效性或商业价值结论。23 篇真实文献是有限实验样本；三次历史 xAI 工程试运行不构成准确率，独立核实的 Verified Gold 仍为 **0**。正式多人权限、完整法律状态管理和生产级安全／可靠性尚未验证。

### 技术、数据、测试与许可

流程：登记／原文 → 可选 Rules 或受控 Grok → 技术特征候选与证据 → 检索／比较 → 研究集合。前端为原生 HTML/CSS/JavaScript，后端为本机 Node.js，分析与验证核心使用 TypeScript；中英文切换不改变原文和存储字段。

正式导航显示工作台、专利资料库、解析、检索、比较和研究集合。旧实验页面在正常服务中转至工作台；仅内部回归测试可设置 `PATENT_LEGACY_UI=1` 保留旧页面直达。原有实验 API 与历史数据不受影响。

`npm start` 默认使用 `http://127.0.0.1:4317/`。公开仓库不含真实全文、Grok 响应或私有修订。可用 `node scripts/rebuild-public-thermal.js` 建立**新的** EPO 快照；接口、版本及使用条款会影响结果，新快照不能替代冻结历史。公开[来源清单](samples/thermal-23-manifest.json)只含公开号与链接。

```bash
npm run typecheck
npm run test:public
npm run test:local
```

公开测试用合成 fixtures 和 Mock Provider，无密钥与付费请求；本机完整测试另检查私有冻结数据，干净克隆不要求通过。CI 只运行公开测试及类型检查。xAI Grok 4.3 真实请求需要本机服务端密钥、免费预检、费用确认和一次性授权，可能收费；预算预留不是服务商账单上限。

原创源码采用 [MIT License](LICENSE)，Copyright (c) 2026 Jannam Ng；引用本仓库或协议规范请见 [CITATION.cff](CITATION.cff)。MIT 不覆盖 EPO 全文、第三方数据或依赖。再利用真实资料请查阅 [EPO 数据说明](https://www.epo.org/en/searching-for-patents/data/linked-open-data)、[公平使用政策](https://www.epo.org/en/service-support/ordering/fair-use)和[网站条款](https://www.epo.org/en/terms-of-use/terms-and-conditions-use-website-european-patent-office)。

## English

**PatentLens — Enterprise Patent Management and Technical Research Assistant** is a local prototype for IP staff and engineering collaborators. It registers patent materials, preserves source and correction history, supports human tags, exact quotations and research notes, and optionally generates feature candidates with free rules or a controlled paid model. **Basic registry and manual research work without AI.** See the [illustrated scenario guide (Chinese)](docs/user-guide/README.md), [capabilities and limits](docs/user-guide/capabilities.md), and the [reproducible end-to-end example](examples/smart-terminal-research/README.md).

> **Online demo:** [Open the interactive GitHub Pages demo](https://lyzerh.github.io/PatentLens/). It uses Synthetic samples and browser-local storage only—no Node.js backend, real patent registry, EPO import, or Grok calls. Run the Node.js service locally for the full application.

### Five enterprise scenarios

| Task | Supported outcome | Entry |
| --- | --- | --- |
| Receive documents | Deduplicated registry, current metadata and correction history | `/patent-library` |
| Understand a claim | Read Claim 1; optionally inspect candidate elements, limitations, relations and quotations | `/patent-features` |
| Build a technical topic set | Filter registered documents; search structured fields in already extracted records | `/patent-library`, `/patent-repository` |
| Explain two solutions to R&D | Manual differences with both exact quotations; optional machine candidate alignments | `/patent-compare` |
| Continue and share work | Save documents, notes and selected versions; export Markdown or JSON | Research collections |

CSV/JSON import stores submitted registry fields; online EPO XML import fetches source fields. The separate `/patent-search` page searches external sources and accepts pasted text **for testing, not registry import**. The feature repository searches existing extraction records, not every registered patent; text candidate and structured field hits differ. `/patent-library` reuses the registry; legacy `/pilot` provides counts and distributions under stated rules. Its AI classification, model comparison and value tools are legacy advanced experiments, not accepted business findings. Collections organize research, not ownership.

### Typical research task

An IP specialist locates two registered patents, reads each Claim 1, optionally checks Rules feature candidates and exact source quotations, then compares the claims side by side. The specialist records reviewed differences and quotations in a research collection and exports Markdown or JSON. The public demo below uses synthetic records; real patent candidates still need professional review.

### Quick demo without an API key

Requires Node.js 24+ and npm. In a clean clone run `npm ci` and `npm run demo:portfolio`, then open [Workspace](http://127.0.0.1:4323/workspace). Import the [three synthetic registry entries](docs/user-guide/demo-registry.json) at `/patent-library` for the manual workflow. For free feature extraction, select EP9000001A1 in `/patent-repository`, preview and run the Rules batch, then inspect `/patent-features`. EP9000001A1–EP9000004A1 and EPO-shaped URLs are **synthetic/mock placeholders, not real sources**. Keep them out of private registries.

### Research artifacts, methodology & verification status

| Area | Current status & explicit limits | References |
| --- | --- | --- |
| Feature schema & comparison | Deterministic v1 schema + verbatim quotation verification; no semantic equivalence claim | [Feature Schema](docs/v0.8.0/patent-feature-v1.md) · [Repository spec](docs/v0.8.0/patent-repository-v1.md) · [Comparison spec](docs/v0.8.0/patent-comparison-v1.md) |
| Annotation & evidence protocol | Gold annotation protocol, evidence standard, and taxonomy defined; independently verified **Gold remains 0** | [Gold protocol](docs/v0.7.0/gold-annotation-protocol.md) · [Evidence standard](docs/v0.7.0/evidence-standard.md) · [Benchmark design](docs/v0.7.0/benchmark-design.md) · [Taxonomy](docs/v0.7.0/taxonomy-v2.md) |
| Reproducible data & examples | Public repo contains synthetic fixtures, a 23-patent publication manifest, and sample JSON/MD exports (no real patent full text) | [End-to-end example](examples/smart-terminal-research/README.md) · [Publication manifest](samples/thermal-23-manifest.json) |
| Verification & security | Public CI runs TypeScript checks + 203 offline tests; local server enforces loopback + CSRF | [Security policy](SECURITY.md) · [Citation metadata](CITATION.cff) |

### Product limits

Schema validity and exact quotations do **not** establish technical meaning; candidate alignment does **not** establish equivalence. PatentLens gives no infringement, freedom-to-operate, validity or valuation conclusion. The 23-document real topic set is limited. Three historical xAI engineering runs support no accuracy claim; independently verified Gold remains **0**. Multi-user permissions, full legal-status management and production security/reliability are not established.

### Technology, data, tests and licensing

Flow: registry/source → optional free Rules or controlled Grok → feature candidates with evidence → search/comparison → collections. Native HTML/CSS/JavaScript, a local Node.js server and TypeScript analysis/validation power the UI; switching languages does not change source text or stored fields. `npm start` defaults to `http://127.0.0.1:4317/`. Public source omits full patent text and private Grok records. A new snapshot can be reconstructed with `node scripts/rebuild-public-thermal.js`, subject to EPO availability, revisions and terms; it cannot replace frozen historical inputs.

Run `npm run typecheck` and `npm run test:public` in a clean clone. `npm run test:local` additionally needs private local data; CI runs public tests and type checking. Real xAI Grok 4.3 use requires a server-side key, free preflight, explicit cost confirmation and one-use authorization; it may incur charges, and budget reservations are not a provider billing cap.

Original code is under the [MIT License](LICENSE), Copyright (c) 2026 Jannam Ng (see [CITATION.cff](CITATION.cff) for citation metadata). MIT does not license EPO full text, third-party data or dependencies. Consult [EPO data information](https://www.epo.org/en/searching-for-patents/data/linked-open-data), [fair use policy](https://www.epo.org/en/service-support/ordering/fair-use) and [website terms](https://www.epo.org/en/terms-of-use/terms-and-conditions-use-website-european-patent-office) before redistributing source material.
