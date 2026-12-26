# ReviseMark · Public Beta 3 R2

[中文](README.md) · Plugin 0.4.0-beta.3 · Brand update based on RC3

When Codex changes a reviewed file, ReviseMark reminds it to keep the requested edits and flag the new draft for review. Track one file per trusted directory. For delivery decisions, see [Independent review](REVIEW.en.md). The plugin does not assess content quality.

**Formerly Project Lint.** The marketplace now displays ReviseMark Preview. Keep using `project-lint@project-lint-preview`. The plugin UI, reminders and sample still say Project Lint. Existing installs need no reinstall or new permissions. Keep the original directory and profile, and uninstall from the same checkout you installed from.

## Compatibility

- **Manual checks** require Node.js 22 or later. No plugin or model is needed.
- **Verified first use** ran on an Apple Silicon Mac mini with macOS 26.7.3 and Codex CLI `0.180.0-alpha.5.1` bundled with ChatGPT. Two fresh, isolated profiles each started once with plain `codex`. One had no plugin. In the other, the user-approved hooks delivered a reminder during one Chinese-language editing trial. The model returned the correct pending-review verdict and challenge code. Uninstall preserved the host UI settings in the configuration.
- **Coverage limits** — We did not test the English exercise, existing profiles, other CLI versions, Linux, long-term reliability or recovery after compaction in this trial. Windows, cloud orchestration and everyday profiles are outside the supported scope. Use hooks only in an isolated local test profile.

On GitHub, choose **Code → Download ZIP** and extract the entire archive, or clone the repository. Open the root containing `verify.cjs` and the hidden `.agents` directory. All eight plugin files match RC3, including the executables and hook definitions tested in RC2. Identify each revision by Git commit and keep checkouts separate.

## Manual checks without installing a plugin

Use Node.js 22 or later. In the package root, run the following in one terminal. Stop on error. Point DIR at a separate, trusted working copy and choose one existing root file before editing. Keep the state directory outside the copy.

```sh
node verify.cjs
export PROJECT_LINT_HOME="$HOME/.project-lint-r2-local"
DIR="/absolute/path/to/copy"
node lint.cjs init "$DIR" README.md
node lint.cjs check "$DIR"
```

Repeat only the last command after editing. Exit 0 means unchanged. For exit 1, read the result. A changed file needs review. Exit 2 indicates an error. Finish with `node lint.cjs disable "$DIR"`. This mode never contacts a model or installs hooks.

## First use with hooks

Use Node.js 22 or later. No npm install is needed. Verify the source and run each command from the full repository or extracted root in one dedicated interactive terminal. Check both printed paths against the requirements below before continuing. Keep the first error and stop if a step fails.

1. Use a separate, independently signed-in local test profile. Explicitly set `CODEX_HOME` to its absolute path. It must contain its own `config.toml`. Never use your everyday profile, copy credentials, clear existing settings or reuse old grants.
2. Start with no active installation, marketplace or trust entries for this plugin. Close other processes using the profile. Set `PROJECT_LINT_HOME` to a new, writable absolute path outside the workspace, separate from manual checks. Isolate the temporary directory and working copy too.
3. Verify that this terminal resolves the official Codex CLI and Node.js. If either is missing, check the installation and PATH first. Leave `PROJECT_LINT_LANG` unset for the tested Chinese exercise. To use English feedback instead, run `export PROJECT_LINT_LANG=en` before startup.

```sh
command -v codex
node --version
codex --version
printf '%s\n' "${CODEX_HOME:?}" "${PROJECT_LINT_HOME:?}"
node verify.cjs
node profile.cjs prepare
```

Verify runs five offline suites. The last suite deliberately includes PL-, spaces and bilingual verdicts in a temporary path. Preserve the first exception and line number on failure. Do not rename the folder to sidestep checks. Confirm the isolated directory and retain the baseline digest from prepare. The checkpoint stores metadata without copying config text. Only then install.

```sh
codex plugin marketplace add .
codex plugin add project-lint@project-lint-preview
```

Save the complete `Installed plugin root` path from the installer. Check that it belongs to this isolated profile. Before granting trust, compare the eight installed files byte for byte with `plugins/project-lint/`. Stop on links, missing or extra files, or changed bytes. Launch normally in the same terminal.

```sh
codex
```

Open [/hooks](https://developers.openai.com/codex/hooks) in the interactive UI. Compare the source, version, resolved installation path and commands with `plugins/project-lint/hooks/hooks.json`. Review SessionStart, UserPromptSubmit, PostToolUse, PostCompact and Stop individually. Trust only entries you understand and approve. Stop if any are changed, mismatched, disabled or untrusted. Exit the UI once all five are active.

If a `ps` permission error or an `account/read` routing error prevents access to `/hooks`, save the version, launch command and sanitized first error. Stop there. Do not relax permissions, edit trust records or automatically retry with `--no-daemon`. That mode was not validated in the successful trial. For a partial installation, see the uninstall section below.

Back in the repository root, substitute the installed path you saved.

```sh
ROOT="/replace/with/installed/plugin/root"
node profile.cjs inspect "$ROOT"
```

installationMatched checks all eight installed files against the manifest. It cannot grant or verify runtime trust. manual_if_changed means cleanup may need individual review if the host leaves changes. Never edit trust fields. Proceed only after reviewing authorization in Codex.

## One live trial

Keep the same shell, CLI and isolated profile after exiting the UI. The trial calls `codex exec` separately. Do not add flags or treat successful UI startup as delivery.

```sh
node trial.cjs
```

This uses one live Codex task in a new temporary directory with workspace-write and skips the Git check only in that demo folder. No auto-trust, extra task or retry. Save the directory. The prompt contains neither the challenge nor the expected verdict.

Require exit 0 and demo_passed. The trial matches the runtime plugin path and profile, session and turn, edit bytes and file set, a fresh code sent after the edit and the correct verdict in both final outputs. accepted remains false. The result applies only to this demo. It cannot approve release or certify compaction or other environments.

Keep the first result. Do not blindly retry. For no_hook_events or post_tool_missing check /hooks, directory and state. echo_missing means no code was returned. incorrect_verdict means a wrong decision or invalid format. For other failures check CLI version, source and that session. Manual check, confirm and UI status cannot replace this trial. Skip disable if no directory was created.

```sh
DIR="/replace/with/the/printed/path"
node lint.cjs doctor "$DIR"
node lint.cjs status "$DIR"
node lint.cjs disable "$DIR"
```

Doctor exits 2 without events. Disable only after the session ends and evidence is saved.

## Use a disposable copy of your work

Set DIR to another trusted directory and choose an existing regular file up to 8 MiB. Use a root filename of 1–121 ASCII characters beginning with a letter or digit. Remaining characters may also include dots, underscores and hyphens. Directory paths may contain spaces.

```sh
node lint.cjs init "$DIR" README.md
```

Init records a baseline digest outside the project. Both init and demo only monitor changes. Neither can pass the release gate. Missing files, links, active bindings or any policy.json, receipt.json or facts.json prevent initialization. Preserve existing files. See [Independent review](REVIEW.en.md) for strict mode.

## Troubleshooting and cleanup

- **No events** — Check the user, test CODEX_HOME and state directory in both client and CLI. Set PROJECT_LINT_HOME to a dedicated absolute path outside the workspace or use ~/.project-lint. State lives under public-beta3. Run doctor and restart in the exact bound folder. Child directories and subagents are excluded.
- **No reminder** — Check trust for SessionStart, UserPromptSubmit, PostToolUse, PostCompact and Stop. Supported shell calls including Python and apply_patch can trigger checks. Unchanged shell metadata can skip a repeat read in the same turn. External and asynchronous writes may be detected later. Stop and check reread the file. Repeated warnings are deduplicated. At most two context messages per turn. Stop warnings may be UI-only.
- **Privacy and cost** — The plugin makes no network requests. Local state includes filenames, task identifiers, digests and event metadata. It does not store raw prompts or tool bodies. Short reminders enter Codex context. Matched commands can still start a process in unbound directories.
- **Finish** — Save evidence and disable each binding using its own DIR. Demo files and state history remain. Once sessions have ended, remove only the installation, source and trust you added.

## Uninstall and restore

Close all clients using this profile. Confirm that its dedicated background service has also stopped. Maintain exclusive access. Leave services used by anyone else or other projects alone. Disable remaining bindings individually with node lint.cjs disable "$DIR". Before uninstall, run node profile.cjs inspect "$ROOT" even for partial trust when possible. Never grant trust for cleanup. Remove only additions from this install.

```sh
codex plugin remove project-lint@project-lint-preview
codex plugin marketplace remove project-lint-preview
node profile.cjs plan
```

Verify removal, directory and expected baseline digest. Supply the complete confirm value from the preview.

```sh
node profile.cjs restore "replace-with-confirm-digest"
```

Recovery still authenticates the baseline and recorded trailing grants. After inspect, it can also preserve one added [tui] table with simple booleans, integers or unescaped double-quoted strings. Existing table edits, unknown grants and other changes require independent review. Never restore across profiles or versions. Check target and uiPreserved before confirming. Require configCleanupVerified=true and sha256 matching target. configBytesRestored is false when preserving added UI preferences. Verify removal separately. Covers config.toml bytes and standard mode only. Use ordinary user-owned files without special ACLs. Host trust history, demo files, caches and system metadata are separate. Leave .hook-trust alone. On concurrent edits, reformatting or any mismatch preserve the files for independent review. Never reset the whole profile or remove unrelated grants.

## License

[MIT](LICENSE) · Copyright (c) 2026 ctseele9394-tech
