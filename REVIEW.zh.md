# 独立验收

[返回入门](README.md) · 仅供已建立独立评审流程的使用者。init 和 demo 不使用本流程。先停用练习绑定，另选一个全新测试目录。默认状态目录为 ~/.project-lint/public-beta3，PROJECT_LINT_HOME 指向其父目录。请放在项目外。

## 样例

在解压根目录逐条执行。样例回执是测试夹具，不得用于实际项目。

    DIR=$(mktemp -d)
    cp sample/* "$DIR/"
    node lint.cjs enable "$DIR" assist 7f2c700fdc475c75841bc7074c999aeb8f32adf5e77b83640070e5dae9bd8ac1
    node lint.cjs gate "$DIR" e96371cd0583fb0ac7c1110856c5451be23c098f6681eee2c5387bba9cf0cde3 7f2c700fdc475c75841bc7074c999aeb8f32adf5e77b83640070e5dae9bd8ac1

样例原件应获准。修改副本里的 guide.txt，运行 check，预期 conflict 和 review_pending。再运行原 gate 命令应拒绝。结束后运行 node lint.cjs disable "$DIR"。

## 绑定与日常判读

    node lint.cjs enable DIR [assist|report|repair] [BASE_RECEIPT_SHA|-] [FACT_SHA]

每个目录一次绑定一项任务。精确匹配实际 cwd，不查父目录，不处理子代理。仅使用可信、无并发写入的本地普通文件。参照 sample 设置 policy.json，scope 固定项目、规则版、成果版、任务和尝试，artifact 为根下单文件名（≤8 MiB），checks 最多 31 项。独立方按原件 SHA-256 出具同 scope 的 receipt.json，各项 pass / fail / pending，review 为 confirmed / pending / rejected。JSON 用 UTF-8、无重复键、各 ≤64 KiB。所有摘要均为小写十六进制。

- 默认 assist。check 的 status 描述证据，disposition 描述处理。consistent 仅表示记录一致，review_pending 需新审，unverified 缺原件或回执，blocked 需核对 causes。check 退出 0 表示记录一致，1 不一致或缺项，2 配置或读取异常。错范围或摘要不符的检查项只列原因，不作为当前成果的证明。
- 已授权正常改稿时，额外传受保护的旧回执摘要 BASE_RECEIPT_SHA。启用时必须原稿与回执全部一致。只有成果摘要独变才把 conflict 标为 review_pending。无此授权不推断编辑意图。其他疑点仍阻断。原回执换版会提示 anchor:changed，新独审由 gate 另核。普通工作用 assist，report 仅提示界面。
- repair 仅供明确授权最终核查，不接收改稿基准。连续会话且只剩成果摘要冲突、其他检查全过时，同一绑定跨所有会话最多请求一次 Stop 续跑。先占名额，禁止改验收依据、回填回执或撤销指定变更。缺权限、预算或只读用 assist。

## 可选事实

独立方先核原始来源及其适用范围，再固定 facts.json 和文件摘要。无改稿基准用 enable DIR assist - FACT_SHA。下列示意需替换 scope 和来源原件摘要。

    {"scope":{…},"subject":"Manual-v2","event":"isolated","cases":5,"outcome":"pass","sourceSha256":"…"}

scope 与策略完全一致。subject 为含版本的短代号，首位字母或数字，其余可含 . _ -，最长 24。event 取 simulation / isolated / production / review，cases 为 1 至 999999 的整数，outcome 取 pass / fail / unknown。来源摘要仅作引用，外部负责核实真伪与时效。卡片仅作范围提示，不能证明文案语义正确，也不能代替独审。事实变化须复核再绑定。未启用时不查该文件。

## 触发与边界

SessionStart、UserPromptSubmit、apply_patch、Bash（含宿主映射的 Shell 与 Python）和 Stop 检查。同轮 Shell 元数据未变则跳过，仍有进程启动开销。异步、外部编辑和其他工具不保证即时检出。Stop 与 gate 重读原件。恢复和压缩后在有名额时重提示。健康且无事实卡时不发正文。同类问题同轮去重，事实共用每轮两条上限，达到上限查 status 和 gate。缺轮次 ID 沿用上一轮，首次启动单计。仅保存绑定、事件元数据、原因与指纹，不保存原始工具正文或提示。快照不证明模型收到，Stop 警告不保证拦截。保留宿主送达、回答与用量证据。

## 交付

    node lint.cjs gate DIR POLICY_SHA RECEIPT_SHA [FACT_SHA]

外部受保护流程事前固定策略和可选事实摘要，独审后提供当前回执摘要。启用事实时三个参数都必需。只允许退出 0 且 accepted=true 时交付输出 sha256 对应的同一不可变原件。不得核后重取可写路径或从待核输入自制通过基准。gate 不认证评审者、宿主送达或同账户篡改，须由调用方强制执行。

## 其他入口

保留 0.2.1 核心。可选的本地 stdio 入口为 node plugins/project-lint/engine/bin/project-lint.cjs --stdio。默认不启动或注册 MCP。
