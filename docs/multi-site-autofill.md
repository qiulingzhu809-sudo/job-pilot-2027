# 多招聘网站填写：牛客插件静态调研与任务三修订

调研日期：2026-12-08。没有安装或运行牛客插件，没有登录牛客或调用其私有填表接口。本报告将打包代码中的静态证据与本项目的设计建议区分。

## 牛客的证据

1. 运营公开说明提前解析网站并维护字段映射库：https://www.nowcoder.com/discuss/864183883103772672 。这不是插件全部实现的完整说明。
2. Google Chrome 更新服务下载扩展 ID `jmejcdhpfajaoooiimlhlfojljblkeni` 的 CRX，manifest 显示名称“牛客网申助手”、版本1.1.7、Manifest V3。content script匹配所有URL，在document_start载入；并非所有URL因此都能正确填写。默认content脚本配置all_frames为false。
3. 包中 page/content/main.entry.js 声明公开配置地址：https://static.nowcoder.com/sparta/sparta-spider/autofill/platform-selectors.json 。实际读取该JSON，存在 ANT、EL、MOKAH、BEISEN、ATSX、HOTJOB、FEISHU 配置，分别包括分区、字段标签、下拉容器、选项、树形地区等选择器。这证明有可复用的组件和平台配置，不能单凭配置推定所有租户都可用。
4. 同一打包文件的extractPageInfo代码扫描输入控件，调用generateElementDict及generateSimpleFragment，处理分区与多记录容器；冲突时有停止逻辑。HTMLSelectElement的一个操作分支赋值后派发input/change事件。另有学校/教育记录身份接口、自定义控件和保存成功观察代码。
5. 打包代码包含page-config、fill-form、module-count、education-record-identities、fill-selector和fill-observations/batch接口。fill-form调用构造的数据包含任务/页面上下文和element_dict，响应消费者读取fields、field_diagnostics及未识别数等；域名白名单加载有远端和打包回退列表。可以确认存在服务端参与路径，但本次没有观察实际运行，不能确定每种页面走什么路径、后端是否调用模型、token用量或是否所有列出的上报路径都会执行。
6. REA分析实际调用：analyze_javascript_application(directory, detail=summary)，父证据 `ev_71a681af034d88fde397bb3a62b7288ecc9b57c29b2cba40551a41726603b54a`，摘要证据 `ev_b4799e511bdf4908c4ce98b72f19b5638594a08408cfb67cd55ecdfaca5c97a0`。目标目录摘要SHA256 `19169ccf64cfb9fca8c9f14054911165be59f61942879dd68a0e192b9673f781`。4个JS解析，无解析失败；大文件语义阶段受堆内存限制，覆盖partial。后续用文本读取核对上述具体代码片段；未将不完整调用图作为完整行为证据。

临时分析文件位于 `/tmp/nowcoder-research.6Ojx53/`，可能随系统清理而消失；本报告保留版本、文件、具体符号和公开来源方便复核。没有复制牛客业务代码到本项目。

## 开源交叉参考

https://github.com/DeepestWind/ApplyKit ，只作为独立参考，不作为牛客源码证据。实际读取src/content/adapters/registry.ts和src/shared/matching.ts：存在通用适配器及Moka/北森/飞书适配器选择；规则评分区分用户映射、专用规则、区块内别名、placeholder、name；歧义和重复经历有单独绑定处理。其README也明确真实站点覆盖有限。此次未运行它的真实站点测试，未直接移植代码。

## 本项目任务三修订

目标改为“多站点通用填写引擎”，Moka成为其中一个验证对象。所有网站都可尝试扫描，但不承诺所有控件都自动填写成功。网页访问权限与填写准确率是不同指标。

层次：

1. 统一字段清单：控件ID、标签、placeholder、邻近文本、区块、类型、候选选项、已有值和重复条目身份，避免每次发送整页DOM。
2. 语义匹配：用户已验证映射优先，然后系统规则、区块内精确别名；冲突列为待处理。学校/专业、籍贯/户口所在地等不可仅做字符串模糊匹配。
3. 组件执行器：HTML文本/textarea/select/radio/checkbox，及Ant/Element类自定义下拉、年月/范围日期、地区树、学校建议框、动态新增经历。点击、等待和回读作为同一操作。
4. 平台补充：Moka、北森、飞书、Hotjob/大易等的区块识别与特殊语义，按真实采样逐一登记，不仅看URL。公司域名也可能使用共同系统，需结合DOM结构特征。
5. 未知字段：仅向模型提交局部字段结构及必要资料；模型输出字段映射/计划，执行器验证后再操作。按平台、租户、表单指纹和适配器版本缓存验证过的映射。
6. 结果报告：已填写且回读一致、原值相同、保留已有值、资料缺失、匹配歧义、控件不支持、网站校验错误；提供暂停/继续与局部重试。填写成功与网站保存成功分开核验。

## 浏览器连接选择

现有本地Harness可以承载通用引擎，先完成执行层和报告，避免同时重写所有连接代码。若要用户直接在自己的Chrome里使用并复用现有登录，再加Manifest V3扩展作为页面连接层；它调用相同标准资料和规则协议。扩展与Harness是两种连接方式，核心匹配和执行设计保持一致。

## 开发拆分与估算

| 子任务 | 验收内容 | 预计投入 |
| --- | --- | --- |
| 3A 通用扫描与匹配 | 普通HTML表单可识别/匹配，陌生页面能输出未匹配项 | 1–2天 |
| 3B 控件执行与核对 | 文本、原生选项、自定义下拉、日期；逐项回读和错误说明 | 2–3天 |
| 3C 多条经历 | 教育、实习、项目、奖项、竞赛的区块及条目绑定，避免交叉写入 | 1–2天 |
| 3D 主流平台验收 | Moka、北森、飞书各选真实页面，补平台特例、暂停继续 | 2–3天 |
| 3E 未知字段与缓存 | 局部模型映射、人工纠正、指纹失效机制和用量记录 | 1–2天 |

以上为开发投入估算，总体7–12个工作日；不是对所有招聘网站覆盖的时间承诺。可先在3A/3B阶段交付可试版本。Chrome扩展连接层另计，待确立交互范围后估算。

统计自动识别字段、可自动填写字段、回读正确字段和实际人工修改字段；分别按系统/租户/页面版本记录。不能用单一页面成功推广为整个系统成功，更不能用宣传视频推导准确率。
