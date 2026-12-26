# ReviseMark · Public Beta 3 R2

[English](README.en.md) · 插件 0.4.0-beta.3 · 基于 RC3 的品牌更新

Codex 改动已审核的文件后，ReviseMark 会提醒它保留改动，并说明新稿仍需复核。每个可信目录跟踪一份文件。要把独立审核结果用于交付，请看[独立验收](REVIEW.zh.md)。插件不评判内容质量。

**原名 Project Lint。** 来源显示名改为 ReviseMark Preview。安装命令仍用 `project-lint@project-lint-preview`，插件界面、提示和样例中仍会看到 Project Lint。已有安装无需重装或重新授权。请保留原目录和配置，卸载时使用安装时的那份源码。

## 兼容范围

- **只想检查文件是否改变**　从下方手动检查开始。需要 Node.js 22 或更高版本，无需安装插件或调用模型。
- **已验证的首次使用路径**　在 Apple Silicon Mac mini、macOS 26.7.3、ChatGPT 内置 Codex CLI `0.180.0-alpha.5.1` 上，使用普通 `codex` 入口和全新隔离配置。无插件对照与安装组各完成一次交互启动。安装组逐项授权后完成一次中文改稿练习，模型返回正确的“待复核”和随机码。卸载后，该测试配置中只留下宿主界面设置。
- **验证边界**　本次没有验证英文练习、已有配置、其他 CLI 版本、Linux、长期稳定性或压缩恢复。Windows、云端编排和日用配置不在支持范围。只在独立的本地测试配置中试用 Hook。

从 GitHub 的 **Code → Download ZIP** 下载并完整解压，或克隆仓库。进入含 `verify.cjs` 和隐藏目录 `.agents` 的根目录。插件的八个文件与 RC3 完全一致，沿用 RC2 已测的可执行文件和 Hook 定义。请按 Git 提交区分版本，不要混用目录。

## 先用手动检查（不安装插件）

使用 Node.js 22+。核对仓库提交或发布包摘要，进入含 .agents 的完整项目根目录。在同一专用终端执行，每步成功后再继续。仅用于你自己的独立副本。状态目录须可写、位于副本以外，保留这一路径以便下次使用。首次 init 须在编辑前运行，替换目录与文件名。

```sh
node verify.cjs
export PROJECT_LINT_HOME="$HOME/.project-lint-r2-local"
DIR="/绝对路径/独立副本"
node lint.cjs init "$DIR" README.md
node lint.cjs check "$DIR"
```

修改后再运行最后一条。退出 0 表示内容未变，退出 1 需检查结果，changed 与 review_pending 表示已改待复核，退出 2 请检查参数、绑定或目录。结束后运行 node lint.cjs disable "$DIR"。此模式不安装 Hook、不修改 Codex 配置、不调用模型，不自动提醒。需要自动提醒请按下节单独安装，使用不同的隔离目录。不要重复 init。

## 首次安装 Hook

使用 Node.js 22+，无需 npm install。核对来源后，在完整仓库或解压目录的根部打开专用交互终端，以下命令逐条执行，核实显示的两个目录都符合下列条件再继续。出错时保存首次结果并停止。

1. 使用专用、已独立登录的本地测试配置。将 `CODEX_HOME` 显式设为该配置的绝对路径，确认其中已有自己的 `config.toml`。不要使用日用配置、复制凭据、清空已有配置或复用旧授权。
2. 专用配置中应没有本插件、同名来源或相关信任。关闭使用该配置的其他进程。将 `PROJECT_LINT_HOME` 设为工作区外新的可写绝对路径，与手动检查分开。确保临时目录和工作副本也独立。
3. 确认本终端能找到官方 Codex CLI 和 Node.js。若缺少命令，先核实安装来源与 PATH。本次验证使用中文。若选择英文反馈，可在启动前设置 `export PROJECT_LINT_LANG=en`。

```sh
command -v codex
node --version
codex --version
printf '%s\n' "${CODEX_HOME:?}" "${PROJECT_LINT_HOME:?}"
node verify.cjs
node profile.cjs prepare
```

verify 运行五组离线测试，不会调用真实模型。末组在带有 PL-、空格和中英文状态词的临时目录内验证。出错时保留首个异常和行号，不要通过改目录名规避检查。核对 prepare 显示的目录并保存 baseline 摘要。未得到基线不要安装。

```sh
codex plugin marketplace add .
codex plugin add project-lint@project-lint-preview
```

记下安装输出中的 `Installed plugin root` 完整路径，核对它属于本次隔离配置。信任前请将安装目录中的八个文件与 `plugins/project-lint/` 中对应文件按字节比对。若文件有增减、链接或内容差异，请停止。在同一终端正常启动。

```sh
codex
```

在交互界面打开 [官方 /hooks](https://developers.openai.com/codex/hooks)，对照 `plugins/project-lint/hooks/hooks.json` 逐项核对插件来源、版本、实际路径和命令。只信任你审阅并同意的 SessionStart、UserPromptSubmit、PostToolUse、PostCompact 和 Stop。若条目有变更、来源不符、被禁用或未获信任，停止练习。确认五项均已启用后退出交互界面。

若在打开 `/hooks` 前遇到 `ps` 权限错误或 `account/read` 路由错误，保留版本、启动命令和脱敏首错，停止本次操作。不要放宽系统权限、改写信任记录或自动改用 `--no-daemon`。该模式不在本次通过范围。需要撤销部分安装时，见下方卸载说明。

回到仓库或解压根目录，填入安装时记录的路径。

```sh
ROOT="/替换为 Installed plugin root 的完整路径"
node profile.cjs inspect "$ROOT"
```

installationMatched=true 仅表明隔离配置内安装的八个文件与清单一致。cleanup 是卸载提示。manual_if_changed 表示宿主卸载后若配置仍有差异，可能需要人工核对。授权以 Codex 为准，切勿改写信任值。只有亲自核实上述授权后才发起下列练习。

## 一次真实练习

退出交互界面后，保持同一终端、CLI 和隔离环境不变。下方命令独立调用 `codex exec`，请勿给练习脚本追加参数。启动成功本身不能证明模型收到提醒。

```sh
node trial.cjs
```

该命令会使用一次真实 Codex 任务的额度。它只在全新临时目录用 codex exec 请求一次改稿，以 workspace-write 运行，仅对此无 Git 的练习目录跳过仓库检查。不代授权、不追加任务、不自动重试。记下 directory。任务原文不含识别码和预期答案。

退出 0 且 stage 为 demo_passed 表示练习通过。它核对实际运行的插件目录、隔离配置、同一会话和回合的事件、改稿字节及文件清单。改稿后才会产生验证用随机码，模型需返回正确状态与码，最终消息必须和 CLI 单独保存的答复一致。accepted 始终为 false。结论仅限这次练习，不代表交付获准、其他版本可用或压缩恢复通过。

出错请保存首次结果，不要直接重派。no_hook_events 或 post_tool_missing 请核对 /hooks、目录和状态路径。echo_missing 表示未取得回码。incorrect_verdict 表示状态判断或格式不符。其他未验证结果先核对 CLI 版本、实际加载路径与本次会话记录。手动 check、doctor、confirm 和界面激活均不能代替真实练习。没有 directory 时无需停用练习。

```sh
DIR="/替换为输出的完整练习路径"
node lint.cjs doctor "$DIR"
node lint.cjs status "$DIR"
node lint.cjs disable "$DIR"
```

doctor 无事件时退出 2。最后一条只在结束会话并保存所需证据后执行。

## 用自己的测试副本

将 DIR 指向另一个可信目录，选一个已存在的普通文件。文件名限英文字母或数字开头，其余可含点、下划线和短横线，最多 121 字符，文件不超过 8 MiB。目录路径可含空格。每个目录只能绑定一项任务。

```sh
node lint.cjs init "$DIR" README.md
```

init 只把初始摘要和绑定存到目录外。demo 和 init 都是变化提醒，永远不能放行交付。缺文件、链接、重复绑定或发现 policy.json、receipt.json、facts.json 时会拒绝。请保留现有资料，核对后按[独立验收说明](REVIEW.zh.md)使用 enable。

## 排查与退出

- **没有事件**　确认宿主和 CLI 使用相同账户、测试 CODEX_HOME 和状态目录。PROJECT_LINT_HOME 可设为工作区外的专用绝对路径，默认 ~/.project-lint，使用 public-beta3 子目录。运行 doctor 查看实际位置。关闭旧会话，再从绑定的真实目录启动。子目录和子代理不在范围内。
- **没有新提示**　核对 SessionStart、UserPromptSubmit、PostToolUse、PostCompact、Stop 的授权和来源。Shell、宿主映射的 Python 及 apply_patch 支持改后检查，同轮 Shell 元数据相同会跳过全文复查。外部和异步写入可能延迟，Stop 与 check 重新读取。相同原因去重，每轮最多两条上下文，Stop 警告可能仅在界面可见。
- **隐私与开销**　插件本身不联网，不保存原始提示和工具正文。状态里会留文件名、任务标识、摘要和事件记录。短提示会进入 Codex 上下文。未绑定目录不发正常检查提示，但匹配的命令仍有进程启动开销。可在启动宿主前设 PROJECT_LINT_LANG=en 使用英文反馈。
- **结束使用**　先留证，逐个核对练习和自用副本的 DIR，分别运行停用命令。停用保留历史记录和练习文件。确认所有会话结束后，只撤销本轮新增的安装、来源与信任。

## 卸载与核回

先退出该配置的客户端，确认只供本次测试使用的后台也已停止。保持独占直到核回，不要停止其他用户或项目的服务。每个尚未停用的绑定先运行 node lint.cjs disable "$DIR"。只移除本轮实际新增的项。如果授权流程中断，卸载前仍应运行 node profile.cjs inspect "$ROOT" 以登记能够识别的本轮授权。不要为清理补授信任。

```sh
codex plugin remove project-lint@project-lint-preview
codex plugin marketplace remove project-lint-preview
node profile.cjs plan
```

确认插件和来源已移除，预览的 dir 与原路径、expected 与 prepare 的 baseline 分别一致。把 confirm 的完整摘要填入下一条。

```sh
node profile.cjs restore "替换为预览中的confirm摘要"
```

原配置与本轮已登记的标准尾部信任块仍按基线核回。若 inspect 已核实安装，另支持独立新增的一段 [tui] 表，限简单布尔、整数或无转义双引号字符串项。保留这段设置，不覆盖原配置。既有表内编辑、重排、未知授权或其他变更不自动处理。不要跨配置或跨版本恢复。

执行 restore 前核对计划的 target 和 uiPreserved。完成后须见 configCleanupVerified=true 且 sha256 等于计划 target。configBytesRestored=true 表示与初始字节一致，uiPreserved=true 时 configBytesRestored=false，表示有意保留界面设置。核对权限与插件、来源移除结果，配置清理本身不能证明卸载。仅核回 config.toml 字节与常规权限，宿主历史信任基线、历史记录、练习文件、缓存及系统元数据另计，不操作 .hook-trust。仅限无特殊 ACL 的普通个人测试文件。若出现并发写入、重排、非标准配置或不匹配，保留现场独立核对，禁止覆盖整份配置或删除其他授权。

## 许可

[MIT](LICENSE) · Copyright (c) 2026 ctseele9394-tech
