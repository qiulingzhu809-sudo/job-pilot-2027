# 浏览器网申插件：可用性与测试方法研究

核对日期：2026-12-09。本文只做官方资料研究和现有测试代码审阅，没有安装插件、操作用户浏览器或完成实站填写。此前浏览器自动化拒绝访问 `chrome://extensions` 的限制仍然有效；以下测试方法不是绕过该限制的执行授权。

## 当前证据能证明什么

`extension/tests/test_extension_load.py:13` 使用独立 Chromium 配置加载 MV3 扩展；第 21 行把 `popup.html` 当普通标签页打开，测试导入与持久化，第 31 行断言填写按钮禁用。它证明扩展能加载、UI 能导入资料，**没有证明从招聘标签页点击插件、取得页面权限、执行填写、再检查招聘页面的整条链路**。

`test_engine.py` 的 DOM 测试和模拟 Chrome API 的 background 测试有价值，但不能替代完整扩展 E2E，更不能作为真实招聘系统已适配的证据。这是根据现有测试代码得出的范围判断，不是新增测试结果。

## 官方支持的自动化方法

Playwright 官方当前要求扩展运行于 Chromium 的 persistent context，并建议使用 Playwright 自带 Chromium；官方指出 branded Chrome/Edge 已移除相关命令行侧载 flags。使用其 `chromium` channel 可以做 headless 扩展测试。应锁定框架与浏览器版本，不能照搬任意旧教程。[Playwright 扩展测试](https://playwright.dev/docs/chrome-extensions)

Chrome 把扩展 E2E 定义为加载扩展后测试用户流程，建议主要断言用户可见结果。直接把 popup URL 作为标签页适合测试界面；若它依赖当前标签页，需要显式处理目标 tab，这本身不等于已经测到工具栏操作。[Chrome 扩展 E2E 指南](https://developer.chrome.com/docs/extensions/how-to/test/end-to-end-testing)

Puppeteer 当前官方指南提供 `page.triggerExtensionAction(extension)` 与 `extension.triggerAction(page)`，用来模拟指定页面上的工具栏 action，再等待对应 popup target；也有 `chrome.action.openPopup()` 示例。对于本项目，触发 action 后仍必须断言真实的页面权限和注入结果，不能把“popup 打开”计为“填表成功”。相关 API 的可用性应以安装版本的类型和运行结果确认。[Puppeteer 扩展指南](https://pptr.dev/guides/chrome-extensions)

`activeTab` 是用户调用扩展后获得的临时权限，允许配合 `scripting` 操作目标页面；跨来源导航会撤销权限，受限的 `chrome://` 页面不在授权范围。因此测试不应通过给正式 manifest 增加所有网站永久权限来掩盖 action/授权路径的问题。[Chrome activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)

## 推荐的完整 E2E 合同

在被允许的测试环境中，使用隔离浏览器配置和虚构资料；测试站点归项目所有。步骤应完整走过：

1. 加载待发布的同一扩展包，记录扩展、浏览器、规则版本。
2. 打开本地招聘表单 fixture，保持该网页为目标 tab。
3. 通过受支持的工具栏 action 路径打开 popup；验证扩展取得的是 fixture 的 tab，而不是 popup 自己。
4. 通过产品 UI 导入资料、识别字段、确认目标域名和资料用途、点击填写。不能直接调用 `runForm` 代替这一步。
5. 等待后台报告完成，同时在**目标网页**断言姓名、下拉选项、日期、多段经历等最终值。扩展报告与网页实际值必须一致。
6. 关闭并重开 popup，确认报告还在且仍绑定原页面；修改一项网页值后重新检查，应出现差异。
7. 断言协议 checkbox、附件和提交按钮没有被操作；监视 fixture 的提交计数，必须为零。
8. 保存失败截图、页面结构摘要、字段状态、错误代码与版本；证据不含真实手机号、简历、Cookie、token 或完整个人资料。

需要同时覆盖：未授权注入、跨域跳转、同 URL 刷新、切换标签页、popup 关闭、重复点击、页面重建控件、慢加载、联动清空旧字段和 iframe。每个场景都要断言最终网页值与未填原因，不能只断言没有抛异常。

## MV3 中断恢复不能依赖内存

Chrome 官方说明 service worker 通常会在空闲 30 秒、单个请求处理超过 5 分钟等情况下终止，且应能应对意外终止；全局变量会丢失，关键状态应持久化。官方另有强制终止 worker 后重新发消息的测试教程，并提醒调试器可能改变正常终止行为。[生命周期](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle)、[终止恢复测试](https://developer.chrome.com/docs/extensions/how-to/test/test-serviceworker-termination-with-puppeteer)

本项目 `background.js` 目前以模块级 `Set` 记录运行中任务。应增加持久任务 ID、目标 tab/document、资料版本、步骤、最后确认字段与终止原因；启动后把无法恢复的旧 running 记录变为“已中断，需重新检查”，防止永久转圈或盲目重填。恢复时重新发现 DOM，不能复用失效 Element 引用。这是建议方案，尚未实现。

## 为什么建议改为侧栏

Chrome Side Panel API 支持与网页并列的持久界面，可配置随标签页切换的行为，需要声明 `sidePanel` 权限。它适合边看申请表边核对逐字段状态，但不能自动解决目标绑定、授权或控件兼容；仍需显式显示公司、岗位、域名和锁定的目标标签页。[Side Panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)

建议把 popup 作为启动入口，侧栏显示资料、扫描计划、实际成功项、未支持项、暂停与重新检查；执行任务始终绑定目标文档，不能随当前焦点变化偷偷换页面。这是产品和架构建议。

## 实站验收与发布门槛

先选一个具体系统和一个明确岗位（例如 Moka 的得力申请表），在合法登录后、最终提交前验收。用户确认资料和目的站点后，记录字段清单；分别统计可自动处理、来源缺失、人工确认、不支持项。未提供的成绩和奖项不造数据。

建议首个可用版本的门槛：已承诺支持字段全部有结果；跨字段误填和静默覆盖为零；报告标记成功的字段均经最终回读验证；每个未填项有明确原因；重复运行不破坏已有内容；重新打开插件后可继续检查；附件、协议和提交保持人工操作。比例类“填写率”必须公开分母，不能把未支持字段或缺失资料偷偷排除来声称接近 100%。

一个企业通过只表示该站点、该版本表单通过，不能宣称全部 Moka 或所有招聘网站通过。第二家企业、更多控件与不同平台应逐步扩展测试矩阵。实站结构中可重复的问题再制作脱敏 fixture，加入后续自动回归。

开发者模式是 Chrome 官方的本地加载方式，加载后运行的是真扩展，不代表成熟度；商店发布是另一个分发流程，需要开发者账号、资料/隐私声明及审核。上架不能代替上述功能验收。[本地加载](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world)、[商店发布](https://developer.chrome.com/docs/webstore/publish)
