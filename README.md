<div align="center">

# JobRadar

**A clearer path through campus recruiting.**

让机会有迹可循，让下一步从容一点。

[启动工作台](#启动工作台) · [安装插件](#安装浏览器插件) · [岗位更新](#岗位数据如何更新) · [当前进展](#当前进展与边界)

</div>

![JobRadar — A clearer path through campus recruiting.](public/jobradar-cover.png)

## 从哪里开始

| 使用方式 | 适合的场景 | 需要启动什么 |
| --- | --- | --- |
| 网页工作台 | 浏览岗位、筛选机会、维护资料与投递进度 | 本地网页；同步私有岗位源还需要 GitHub CLI |
| 浏览器插件 | 在自己已登录的 Chrome / Edge 当前申请页填写 | 加载 `extension/`，不需要运行 Harness 或模型服务 |
| 网页智能填写 | 从岗位列表启动独立浏览器，查看填写结果 | `npm run dev:all` 启动网页、Harness、岗位读取器 |

**插件和网页 Harness 是两套执行路径。** 插件复用当前浏览器登录状态；Harness 每个任务使用独立 Chromium 目录。两者的修复和兼容性不能相互替代，资料也不会自动同步。

## 启动工作台

完整本地环境需要 Node.js **22.13+**、Python **3.12+**、[uv](https://docs.astral.sh/uv/) 和 [GitHub CLI](https://cli.github.com/)。仅使用插件不需要这些依赖。

```bash
git clone https://github.com/qiulingzhu809-sudo/job-radar.git
cd job-radar
npm ci
npm run setup
gh auth login
npm run dev:all
```

- 工作台：[http://localhost:3000](http://localhost:3000)，以终端输出的地址为准。
- Harness 健康检查：[http://127.0.0.1:8765/health](http://127.0.0.1:8765/health)，应返回 `status: ok`。
- 首次启动会初始化本地数据库，并读取 GitHub 最新成功数据；大量历史记录的首次导入可能需要几分钟。
- 私有数据源需要当前 `gh` 账号有仓库读取权限。克隆本公开仓库不会自动授予该权限。

只运行网页：

```bash
npm ci
npm run dev
```

该命令不启动 Harness 或岗位读取器。可以在另一个终端运行 `npm run feed:pull` 立即检查岗位更新，或使用下文的自有 JSON 数据源。离线时可以继续查看已成功导入的本地数据。

## 安装浏览器插件

当前源码包含 **0.2.2 开发版**，尚未上架 Chrome Web Store / Edge 商店。版本号用于区分代码构建，不表示已经发布正式产品。

### 第一次安装

1. 克隆本仓库；或在 GitHub 点击 **Code → Download ZIP**，解压源码。
2. Chrome 打开 `chrome://extensions`；Edge 打开 `edge://extensions`。
3. 开启**开发者模式**，点击**加载已解压的扩展程序**。
4. 选择源码里的 **`extension` 文件夹**。该文件夹直接包含 `manifest.json`，不要选择仓库根目录，也不要选择 ZIP 文件。
5. 在浏览器扩展菜单固定 **job-radar · 网申填写**。

插件没有构建步骤，不需要启动网页、Python 或浏览器服务，主要面向 Chrome / Edge。

### 导入资料并填写

1. 在工作台的“网申资料库”导入、核对并保存资料，点击**导出备份**得到 JSON。
2. 在插件中选择**导入资料 JSON**，也支持粘贴 JSON。如果插件是在本机工作台页面打开，还可以点击**读取当前雷达资料**。
3. 切换到招聘网站的**具体申请表**，在普通 Chrome / Edge 窗口自行完成登录。
4. 打开插件，点击**识别当前表单**，核对目标网址并勾选资料用途确认。
5. 点击**一键填写当前页面**，查看逐字段结果；必要时点击**重新检查结果**。
6. 自行处理缺项、附件和协议，**最终提交由你操作**。

插件不直接识别 PDF。PDF 可以先在工作台本地解析，核对后再导出 JSON。多段教育、实习、项目、奖项、竞赛和证书可以保存到资料库，但网站本身可能没有对应栏目，或控件尚未支持。

`extension/demo/profiles/` 提供完整和缺项测试 JSON，**所有内容均为虚构示例**，不能作为真实求职资格提交。手机号占位值需要替换，网站可能拒绝其格式。

### 更新已有安装

- Git 安装：在原仓库目录执行 `git pull --ff-only`，然后在扩展管理页点击插件的**重新加载**。
- ZIP 安装：先解压新源码，用完整的新 `extension/` 文件夹替换原安装目录中的文件，再点击**重新加载**。不要只替换弹窗或单个脚本。
- 重新打开插件并识别表单，无需为更新而刷新尚未保存的招聘申请页。
- 若提示“填写核心与界面不一致”，必须完整重载插件后再试。旧核心报告不会作为当前填写结果使用。

插件可更新自己在**同一文档中填入且未被改动**的旧值；手动修改、网站原有内容，以及重载前无法追溯归属的值会保留。新 JSON 缺少某字段时，不会自动清空网页旧值。重新导入会替换插件资料并清除旧扫描，需要重新确认填写。

更多权限、限制及测试说明见 [extension/README.md](extension/README.md)。

## 岗位数据如何更新

```text
私有数据仓库的 GitHub Actions
    ↓ 定时下载来源、清洗、按键追加
feed-data 分支：manifest.json + jobs.json.gz
    ↓ 本机读取器检查版本和 SHA256
本地岗位数据库
    ↓ 网页定时刷新
搜索、城市 / 方向 / 行业筛选、岗位详情与进度
```

- 私有仓库配置每天 **北京时间 08:00（UTC 00:00）**执行，并支持 Actions 手动 **Run workflow**。GitHub 调度可能延迟或跳过，“定时”不代表准点保证。
- 采集在 GitHub 执行，**电脑和 Codex 不需要保持开启**。
- `npm run dev:all` 启动的读取器只下载成功产物，不在本机重新爬取；启动时检查，成功后每 **5 分钟**检查一次，失败后每分钟重试。
- 网页每分钟刷新岗位列表。已拉过代码的项目，启动读取器后同样能获取更新，岗位数据不依赖一次 `git pull`。
- 公司、岗位名、URL 组合键尚未存在的记录会追加导入；已有记录和投递进度保留。**不会用新来源覆盖旧记录，历史失效信息也可能保留**，申请前要核对官网。
- 网页显示的获取时间是最近成功产物时间，不表示每条记录已重新核验，更不保证来源覆盖全部岗位。

默认数据源为维护者的私有仓库 `qiulingzhu809-sudo/job-pilot-feed-private`，产物位于 `feed-data` 分支。可用环境变量配置自己的仓库：

```bash
JOB_FEED_REPO=owner/private-feed npm run dev:all
```

没有私有仓库权限时，可以使用自己的标准 JSON：

```bash
JOB_RADAR_URL=http://localhost:3000 JOB_FEED_URL=/absolute/path/jobs.json npm run feed:sync
```

接口接受 `{ "jobs": [...] }`，当前数据模型限定 **2027 届**，状态可为“可投递”“待核验”或“已截止”；字段契约见 [结果数据契约](skills/campus-job-radar/references/result-schema.md)。`feed:sync` 可做更新；云端读取器使用追加模式。HTTPS 来源和只读令牌也可通过 `JOB_FEED_URL`、`JOB_FEED_TOKEN` 配置，令牌不能写入前端或 Git。

查看最新结果：私有仓库 **Actions** 看运行是否成功，`feed-data/manifest.json` 看获取时间、总数和新增数，工作台顶部看本地是否同步到该版本。本地读取日志位于 `.runtime/feed/sync-runs.jsonl`；云端日志、清洗规则和部署注意事项见 [数据同步说明](docs/sma-feed.md)。

## 从网页走一次申请

1. 在资料库导入 JSON，或上传 PDF 后核对识别草稿，再保存标准资料。教育优先从简历读取，缺失的成绩、奖项、竞赛和自我介绍可补充。
2. 搜索并选择具体岗位，核对官方地址与招聘状态；汇总线索可能只有公司列表页，需要自行确认真实岗位。
3. 点击**智能填写**，确认岗位名称与详情／申请链接。也可以选择**先打开岗位，不发送个人资料**。
4. 在 Harness 打开的独立浏览器进入申请表；如果要求登录或验证码，由你完成，再回到网页点击**继续填写**并确认用途。
5. 查看任务状态、真实浏览器画面及逐字段报告。需要时暂停，人工补充；未知字段可手动建立映射，核对成功后复用。
6. 自行上传附件、处理协议和最终提交。按实际结果更新投递阶段，系统不会因为填写结束就标记“已投递”。

网页资料在浏览器 localStorage，插件资料在 `chrome.storage.local`，**导入其中一处不等于另一处也有资料**。Harness 不复用普通 Chrome 或插件的登录状态；每个任务独立保存浏览器状态，重启服务后内存任务不能恢复。

## 当前进展与边界

| 模块 | 当前状态 |
| --- | --- |
| 岗位云端采集与本地追加 | 包含版本、校验和错误日志 |
| 工作台筛选、资料导入与手动进度 | 可用；后台岗位刷新保留所选目标 |
| PDF 资料解析 | 本地解析 + 草稿核对；复杂布局仍需人工补充 |
| Chrome 插件 | 开发版；资料导入、部分控件、多段条目、回读和版本校验已有实现 |
| 网页 Harness | 打开岗位申请页并返回逐字段检查报告；部分控件适配仍在完善 |
| 全招聘系统适配 | 持续扩展中，各招聘系统的字段与控件需要分别适配 |

## 路线图

从发现机会到准备面试，逐步让求职过程中的资料和经验积累下来。以下按推进顺序组织，不代表已发布能力或固定交付日期。

### 1. 让机会更清楚

- [x] GitHub Actions 定时采集、成功产物校验与本地追加同步。
- [x] 岗位搜索、城市／方向／行业筛选与手动投递阶段记录。
- [ ] 改善城市与行业归一化，区分具体岗位和公司级招聘线索。
- [ ] 补充截止日期、失效链接复核和来源覆盖情况，减少重复与过期信息。

### 2. 让申请更可靠

- [x] 结构化资料库、JSON 导入导出、PDF 本地解析与草稿核对。
- [x] 浏览器插件和网页 Harness 的初步填写与逐字段报告。
- [ ] 完善申请表填写，优先解决学校搜索、日期、级联地点和多段经历。
- [ ] 扩展 Moka、飞书招聘、北森等系统的适配与回归样例。
- [ ] 完善资料共享、人工纠错与映射复用，避免重复输入和无效模型调用。
- [ ] 支持岗位对应的简历版本、申请材料清单与更清晰的进度管理。

### 3. 面试 Agent：从材料到练习

- [ ] **岗位准备**：结合 JD、已确认简历和目标轮次，生成面试准备清单与练习计划。
- [ ] **经历深挖**：围绕项目、实习和竞赛追问，帮助梳理个人贡献、技术决策和可验证的结果。
- [ ] **模拟面试**：支持技术面、项目面和行为面，按回答继续追问，提供基于回答内容的反馈。
- [ ] **知识补强**：整理薄弱点与错题，安排针对性练习和复习，跟踪掌握情况。
- [ ] **面试复盘**：由用户导入面试记录，整理问题、回答不足和下一轮行动项，逐步沉淀个人题库。

面试 Agent 以准备、模拟和复盘为主。引用公司或岗位信息时标明来源与时间；生成建议不补造求职经历，也不将练习评分当作真实录用预测。

### 4. 把整个过程连接起来

- [ ] 关联岗位、简历版本、投递阶段、面试安排与复盘记录。
- [ ] 提供用户可配置的截止提醒、准备进度和待办视图。
- [ ] 支持个人资料与求职记录的备份、导出和删除，明确可选模型服务的数据使用范围。

## 本地存储与隐私

- 公开仓库包含代码、规则和明确标注的虚构测试样例，不包含真实岗位库、个人简历、账号凭据或真实投递记录。
- 网页资料保存在 localStorage，PDF 保存在 IndexedDB；插件保存在 `chrome.storage.local`。这些都是本地存储，**不是加密保险库**。
- `.runtime/`、`browser-worker/.runtime/` 保存下载数据、日志、浏览器目录和临时文件；已被 Git 忽略，不能分享或提交。
- 登录、验证码、证件、附件和最终提交保留人工确认。插件不自动上传文件或点击提交。
- 默认不需要模型 API Key。可选的简历模型解析会发送用户明确选择的简历文字；可选映射只发送字段标签、选项和资料路径。模型配置和第三方服务的具体费用由使用者管理。
- 岗位线索、时间与分类来自来源和规则，不代表与企业存在合作，也不保证岗位当前仍开放。

## 开发与检查

```bash
npm run lint
npm run build
node scripts/test-profile.cjs
node scripts/test-resume.cjs
node scripts/test-mapping-api.cjs
node scripts/test-cloud-feed.cjs
uv run --project browser-worker python -m unittest discover -s browser-worker/tests -v
node extension/tests/test-profile.mjs
node extension/tests/test-background.mjs
node extension/tests/test-core-version.mjs
uv run --project browser-worker python -m unittest discover -s extension/tests -p 'test_*.py' -v
```

已启动网页时，可执行岗位选择回归：

```bash
uv run --project browser-worker python scripts/test-radar-selection.py
```

浏览器回归使用隔离环境和虚构资料，不操作日常浏览器的登录账户。模型相关服务为可选项，默认本地路径无需模型调用。

```text
app/                         网页工作台、资料与 API
extension/                   无构建步骤的 MV3 浏览器插件
browser-worker/              Python / Playwright 本地 Harness
db/ · drizzle/               数据模型、初始化与迁移
scripts/                     云端读取、导入与回归检查
docs/                        设计、测试及使用说明
skills/campus-job-radar/     外部 Agent 网申交接流程
```

内部部分模块和存储键仍使用 `job-pilot`，用于兼容已有资料，不影响项目名称。更改数据库模型后用 `npm run db:generate` 生成迁移，并随代码提交。

## 部署

岗位采集与网页托管独立：GitHub Actions 负责采集，本地或服务器负责读取。网页采用 React / TypeScript、vinext / Vite 与 Cloudflare Workers / D1。仓库中的托管配置依赖实际平台环境，不能把纯静态部署等同于完整服务。

部署到其他服务器时，需要为读取器配置私有数据仓库的只读认证；不要把 GitHub Token 暴露给前端。Harness 保持本机运行，**不能把 localhost 接口公开到互联网**。插件可以独立使用，无需部署 Harness。

## 参与与许可

欢迎反馈具体网站、字段类型、复现步骤与脱敏截图。请勿在 Issue、PR 或日志中粘贴真实简历、证件、Cookie、验证码或令牌。

仓库当前未附开源许可证。公开可见不等于已经授予 MIT 或其他开源许可，许可条款待维护者确定。
