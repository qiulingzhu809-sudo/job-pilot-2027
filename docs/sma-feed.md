# GitHub 每日采集与雷达读取

采集代码位于私有仓库 qiulingzhu809-sudo/job-pilot-feed-private。GitHub Actions 的 Daily SMA job feed 每天北京时间 08:00（UTC 00:00）下载 SMA 公开 JSON，另支持手动 Run workflow。GitHub 定时调度可能延迟，电脑和 Codex 无需开启。

## 数据在哪里

- 私有仓库 main：scripts/sync-sma.py 和 .github/workflows/daily.yml。
- 私有仓库 feed-data：manifest.json（最新成功时间、总数、新增数、校验值）、jobs.json.gz（累计岗位 JSON 的压缩文件）、runs.jsonl（开始结束时间和错误）、snapshots/（原始来源快照）。
- 原有 jobs.json 是旧采集器的历史文件，保留不删除；新数据请看 manifest.json 和 jobs.json.gz。
- Actions 每轮保留 14 天诊断 Artifact。下载或校验失败不会替换上一版成功数据；历史数据以公司、岗位原文、链接去重，只追加新键，不覆盖已有资料。

## 雷达怎么更新

全新克隆不需要复制旧电脑的数据库、JSON 或私有爬虫源码。一次性安装依赖并使用有私有数据仓库读取权限的账号登录 gh，然后运行 npm run dev:all。首次启动自动初始化空数据库、检查云端版本并导入累计岗位；完整导入可能需要几分钟。页面“云端岗位数据状态”显示同步中、最新成功获取时间或读取失败原因。这里的“最新”指 GitHub 最近一次成功采集的版本，不代表来源在每秒实时更新。

本机首次运行 gh auth login，确认账号有私有仓库读取权限。之后正常使用 npm run dev:all 即可：网页、Harness 和云端结果读取器一同启动。读取器启动后等待 10 秒，此后每 5 分钟检查云端 manifest，版本未变则跳过，失败每分钟重试。它不采集 SMA，只读取 GitHub Actions 的产物。

读取器在服务端调用 gh，不向浏览器发送 GitHub Token。校验 SHA256、解压 JSON，再把未存在的岗位追加到雷达数据库。雷达每分钟刷新列表，保留原有岗位和投递记录。可手动执行 npm run feed:pull。运行摘要在 .runtime/feed/sync-runs.jsonl，最新云端抓取时间为 fetchedAt。

关闭电脑不会停止 GitHub 的每日采集；重新启动雷达会读取云端最新成功版本。若把雷达部署到其他服务器，该服务器也需要配置具有本私有仓库只读权限的 GitHub 认证，并运行同一个读取器；不能让匿名前端直接访问私有仓库。

## 清洗规则

仅接收明确 2027 届记录，届别冲突、其他届别和无效链接隔离，广告不导入。城市去“市”并去重，岗位仅按括号外逗号、顿号和分号拆分，行业沿用来源，方向为规则标签。不会猜测每个岗位的实际城市或缺失的截止年份。所有新记录标记为待核验或已截止，汇总站线索不冒充独立岗位官网核验。

旧爬虫代码与历史文件保留，旧的 Codex 本地每日采集任务已暂停。无需同时运行本地采集。
