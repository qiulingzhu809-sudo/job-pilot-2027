# 通用控件执行（任务三第二步）

实现位置：browser-worker/src/job_pilot_browser/controls.py。现有通用、Moka及中新赛克填写流程通过fill_and_upload调用共享控件层。附件上传保留独立按钮，字段填写不触发上传。

已实现：文本/textarea、原生select、原生date/month、标注radiogroup的单选组、ARIA option/treeitem和部分Ant/Element/Moka/北森下拉选项。学校、专业、城市候选仅点击唯一精确选项。可编辑搜索框输入的查询文字不能单独作为选中成功依据，需要选中值标记。未知、只读或不唯一控件返回具体结果。

目前基础映射仍仅覆盖10类字段（姓名、手机号、邮箱、出生日期、现居城市、意向城市、学校、专业、性别、最高学历）；重复条目绑定、通用字段扫描和所有页面字段发现属于后续任务。控件函数可独立复用于其他资料字段。

不会将“现居地”映射到“户口所在地”。网页已有不同内容默认保留。年月资料不能补造日后写入date。原生选项只匹配唯一文本或value。每次操作读取页面值及原生validity/aria-invalid；回读一致不表示服务器已保存。

API新增field_results（label/status/reason），界面可展开逐字段结果。结果不包含用户实际填写值。区分filled、same、preserved、source_missing、not_found、ambiguous、unsupported、option_missing、unverified、mismatch、validation_error、invalid_source、failed。

限制：自定义日历弹窗、多列级联地区树、动态经历和跨控件关联尚未完整实现；未通过真实招聘网站的全面回归，不能把测试表单成功视为所有招聘网站可用。树形选项目前只支持已展开且唯一的完整文本，不自动猜测父子路径。无模型调用。

验证命令：

```sh
uv run --project browser-worker python -m unittest discover -s browser-worker/tests -p test_controls.py -v
uv run --project browser-worker python -m unittest discover -s browser-worker/tests -p test_form_detection.py -v
npx tsc --noEmit
```

使用真实无头Chromium的本地内存测试表单，涵盖原生表单、portal候选、单选、已有值、同名歧义、户籍语义隔离、日期缺日、只读控件、浏览器校验、框架清空字段、搜索文字未选中，以及Harness结果和不隐式上传附件。未使用真实用户资料。
