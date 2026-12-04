> **在线演示：** [打开 PatentLens 交互式演示](https://lyzerh.github.io/PatentLens/)。这是仅含 Synthetic 样本、数据保存在当前浏览器的前端演示；不连接 Node.js 后端，不提供真实专利登记、EPO 导入或 Grok 调用。完整本机应用仍需启动 Node.js。历史 v1.0.3 标签未部署应用，标签指向保持不变。
>
> **Online demo:** [Open the interactive PatentLens demo](https://lyzerh.github.io/PatentLens/). It uses Synthetic samples and browser-local storage only; it does not connect to the Node.js backend or provide real registry, EPO import, or Grok services. The full local app still requires Node.js. The historical v1.0.3 tag did not deploy the app and remains unchanged.


# PatentLens — 企业专利管理与技术研究辅助系统


[![Public CI](https://github.com/lyzerh/PatentLens/actions/workflows/ci.yml/badge.svg)](https://github.com/lyzerh/PatentLens/actions/workflows/ci.yml)


[中文](#中文) | [English](#english)


## 中文


PatentLens 是面向企业知识产权专员和研发协作者的**本机研究原型**。它帮助团队登记收到的文献，保留来源及更正履历，整理技术标签、逐字引文和研究备注；需要时可选用免费规则或受控付费模型生成技术特征候选。**基本管理与人工研究无需 AI。**


**[图文用户指南：按企业场景操作](docs/user-guide/README.md)** · [能力与限制](docs/user-guide/capabilities.md) · [在线交互演示（Synthetic）](https://lyzerh.github.io/PatentLens/) · [最新 Release](https://github.com/lyzerh/PatentLens/releases/latest)


### 解决什么问题


研发提出“找出已有散热方案并说明区别”时，IP 专员需要核对公开号、整理来源、阅读权利要求、保存差异和证据，并在下次讨论时恢复研究。PatentLens 集中这些小规模专题资料，减少重复整理；技术解释仍需人员核验。它不等于完整企业 IPMS 或全球检索系统。


| 企业场景 | 实际产出 | 入口 |
| --- | --- | --- |
| 收到一批专利资料 | 去重登记、当前元数据、原值与更正履历 | `/patent-library` |
| 整理散热等专题 | 登记记录筛选；已有解析记录的技术字段检索 | `/patent-library`、`/patent-repository` |
| 了解一项技术方案 | Claim 1 原文、可选机器候选要素／限定／关系及证据 | `/patent-features` |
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


### 产品边界


机器候选的格式与引文位置检查不证明语义正确；候选对齐不证明技术等同。系统不提供侵权、FTO、有效性或商业价值结论。23 篇真实文献是有限实验样本；三次历史 xAI 工程试运行不构成准确率，独立核实的 Verified Gold 仍为 **0**。正式多人权限、完整法律状态管理和生产级安全／可靠性尚未验证。


### 技术、数据、测试与许可


流程：登记／原文 → 可选 Rules 或受控 Grok → 技术特征候选与证据 → 检索／比较 → 研究集合。前端为原生 HTML/CSS/JavaScript，后端为本机 Node.js，分析与验证核心使用 TypeScript；中英文切换不改变原文和存储字段。详见 [Feature Schema](docs/v0.8.0/patent-feature-v1.md)、[特征库](docs/v0.8.0/patent-repository-v1.md)和[人工审核](docs/v0.7.0/human-annotation-pilot.md)。
