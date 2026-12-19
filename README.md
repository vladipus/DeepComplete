# DeepComplete

A deliberately tiny VS Code extension that provides inline autocomplete suggestions with DeepSeek's Fill-In-Middle completion API.

## Origin and attribution

DeepComplete is a fork of [the original upstream project by lhr0909](https://github.com/lhr0909/deepseek-fim-autocomplete-vscode-extension), originally created by Simon Liang. The original repository is the upstream source for this fork.

This fork is maintained at [vladipus/DeepComplete](https://github.com/vladipus/DeepComplete).

Release history is in [CHANGELOG.md](CHANGELOG.md). Vulnerability reporting and the extension security model are documented in [SECURITY.md](SECURITY.md).

## Features

- TypeScript extension code with no runtime dependencies.
- VS Code inline completions at the cursor, including virtual workspaces and notebook cells.
- API key stored in VS Code SecretStorage rather than settings.
- Manual-by-default requests, with optional automatic suggestions and configurable sensitive-file exclusions.
- Compact status bar (`DeepComplete · Flash · Auto`, or `DeepComplete · SENSITIVE` for protected files) with token/spend details in the tooltip and states for missing-key, disabled, paused, backoff, and in-flight requests.
- One-time per-document sensitive-file override that expires when the file is closed or VS Code restarts.
- Settings menu with key testing, model and trigger-mode switching, an enable toggle, and local usage/cost statistics.
- Quick controls to pause for 15 minutes, disable for the current workspace, or toggle the active editor language.
- Per-language exclusions default to `markdown`, `plaintext`, and `log`; `deepcomplete.disabledLanguages` is fully configurable.
- VS Code `http.proxy` support with `http.proxyStrictSSL`, `http.proxyAuthorization`, and `http.noProxy`.
- Automatic retry backoff for rate limits and transient failures, with auth failures paused until the key changes.
- Prefix and suffix context sent to the configured DeepSeek endpoint.
- Simple settings for model, base URL, token limit, temperature, trigger mode, timeout, context size, and exclusions.
- Unit tests, VS Code extension-host integration tests, linting, and CI.

## Setup

1. Package or install the extension.
2. Click the **DeepComplete** status-bar item, or run **DeepComplete: Open Settings Menu**, and choose **Set API Key**. The key is entered in VS Code's masked password prompt and stored with the `SecretStorage` API, not in `settings.json`.
3. Put the cursor in a file and press `Ctrl+Alt+Space` (`Cmd+Alt+Space` on macOS) or run **DeepComplete: Trigger Inline Completion**.

The menu also provides **Test API Key**, **Replace API Key**, **Clear API Key**, **Pause for 15 Minutes** / **Resume Requests**, **Workspace: Enabled/Disabled**, a language toggle for the active editor, an enable toggle, trigger-mode and model selectors, **Usage & Cost**, and a link to the extension settings. **Test API Key** sends one tiny synthetic request to the configured endpoint to verify the key and model. The stored key is never displayed in the menu. DeepComplete migrates settings from the legacy namespace used by earlier builds and removes the old keys when VS Code still has the previous extension registered. A plain-settings API key left by an older build is moved into SecretStorage. A key stored in SecretStorage by the previous extension ID cannot be transferred between extension IDs by VS Code, so it must be entered once after rebranding. The 15-minute pause applies to the current window; the workspace opt-out is stored in workspace settings; the language toggle updates `deepcomplete.disabledLanguages`.

When DeepComplete activates without a stored key, it shows a warning with a **Set API Key** button. The default trigger mode is `manual`. Switching to `automatic` from the menu requires an explicit privacy confirmation. The status bar shows a key icon when no API key is stored, and a warning icon with details when the last request failed. After a `401`/`403` or invalid-configuration response, automatic requests pause until the key or settings change; rate limits, server errors, and network failures use exponential backoff (respecting `Retry-After`). A manual trigger or **Test API Key** still lets you retry immediately.

## Settings

Example `settings.json`:

```json
{
  "deepcomplete.model": "deepseek-flash",
  "deepcomplete.baseUrl": "https://api.deepseek.com/beta",
  "deepcomplete.maxTokens": 64,
  "deepcomplete.temperature": 0.2,
  "deepcomplete.triggerMode": "manual",
  "deepcomplete.debounceMs": 500,
  "deepcomplete.timeoutMs": 10000,
  "deepcomplete.maxPrefixChars": 3000,
  "deepcomplete.maxSuffixChars": 1000,
  "deepcomplete.disabledLanguages": ["markdown", "plaintext", "log"]
}
```

All endpoint, context, model, credential-adjacent, and language settings are **application-scoped**, so a repository's workspace settings cannot change the endpoint or expand what is transmitted. The base URL must be an absolute HTTPS URL; HTTP is accepted only for `localhost`, `127.0.0.1`, and `[::1]`. Provide the API base without `/completions`; the extension appends it.

`excludedGlobs` is a best-effort safety net, not a guarantee. Matching files are skipped in both manual and automatic modes. It supports `*`, `**`, `?`, character classes, and brace alternatives such as `{json,yaml}`, ignores case, and normalizes Windows path separators.

The default block list covers common places where credentials live: `.env*` and other credential dotfiles (`.npmrc`, `.pypirc`, `.netrc`, `.git-credentials`, `.pgpass`, `.vault-token`, `.htpasswd`), SSH/GPG/cloud CLI folders (`.ssh`, `.gnupg`, `.aws`, `.azure`, `.kube`, `.docker`, `.config/gcloud`, `.config/gh`), private keys and certificate stores (`.pem`, `.key`, `.p12`, `.pfx`, `.p8`, `.jks`, `.ppk`, `.kdbx`, `.ovpn`), credential-like config files (`*secret*.json`, `*password*.yaml`, `*credential*.ini`, `*token*.env`, etc.), service-account JSON, Terraform variable files (`*.tfvars`), and shell/database history files. Any filename containing `pwd`, `login`, or `keystore` is skipped regardless of extension. Non-code file types are also skipped by default: Markdown/RST/AsciiDoc/Org, `.txt`/`.text`/`.log`, JSON/JSONC/JSON5/JSONL/NDJSON, YAML/TOML/XML, INI/CFG/CONF/properties, CSV/TSV, Windows registry/policy/setup files (`.reg`, `.inf`, `.pol`), plists, lockfiles, and common ignore/editorconfig files. Binary, archive, media, executable, and document extensions (e.g. `.exe`, `.dll`, `.so`, `.bin`, `.zip`, `.png`, `.mp4`, `.woff2`, `.pdf`, `.docx`), source maps/minified bundles, databases, crash/core/heap dumps, backups, trace captures, and SQL dump/backup files are excluded too. Directory-name defaults protect files under `secret`, `secrets`, `credentials`, `passwords`, `keys`, `keystore`, `keychain`, and `private-keys` folders (including `.dot` versions and prefixed variants such as `app-secrets` or `prod_credentials`). Common system locations are also excluded: Linux/macOS `/etc`, `/private/etc`, `/root`, `/boot`, `/proc`, `/sys`, `/dev`, `/usr/local/etc`, `/var/log`, `/var/lib`, `/var/backups`, `/run/secrets`, `/var/run/secrets`, and `Library/Keychains`; Windows `System32/config`, `System32/drivers/etc`, `System32/winevt`, `System32/LogFiles`, `ntds`, `repair`, `Minidump`, and Microsoft `Credentials`, `Protect`, `Crypto`, and `Vault` stores under `AppData` and `ProgramData`. The complete list is visible in VS Code Settings under `deepcomplete.excludedGlobs`; user-supplied patterns replace the defaults. When the active editor matches the block list or trips the binary-content guard, the status bar shows `$(lock) DeepComplete · SENSITIVE` and its tooltip explains why requests are skipped. Click that status item (or run **DeepComplete: Allow Sensitive File for This Session**) to review a modal confirmation and allow that open document temporarily. While overridden, the status shows `$(unlock) DeepComplete · SENSITIVE OVERRIDE` and requests are permitted in manual or automatic mode. The one-time allowance ends when the file is closed or VS Code restarts; clicking the override status or running **DeepComplete: Revoke Sensitive File Allowance** ends it sooner. If you choose **Allow for This File** from the manual-trigger exclusion warning, the same per-document override applies.

`disabledLanguages` defaults to `markdown`, `plaintext`, and `log` to avoid noisy completions. Language IDs are matched case-insensitively; toggle the active editor's language from the settings menu or edit the list directly.

`deepcomplete.disableInWorkspace` is the single workspace-overridable setting, scoped to the window. Workspace settings can use it to turn DeepComplete off for that workspace, but cannot enable DeepComplete, alter its endpoint, or change its credentials.

The default model is the lower-cost `deepseek-flash`. Set `deepcomplete.model` to `deepseek-v4-pro` if you prefer that model.

## Usage and cost

**DeepComplete: Open Settings Menu → Usage & Cost** shows local statistics for successful API responses: request count, input/output tokens, cache-hit percentage, and estimated spend per model. The counters are stored only in VS Code's local extension state and are never sent anywhere; use **Reset Usage Counters** to clear them.

Costs are estimates based on DeepSeek list prices at the time of each request, using the published peak/off-peak schedule (weekday peak windows in UTC) and excluding Chinese public holidays. Custom endpoints, price changes, failed requests, and rate limits can make the real bill differ. The built-in price table covers `deepseek-flash` and `deepseek-v4-pro`; unknown models still show token counts but no cost estimate.

## Privacy and data flow

DeepComplete sends source text to an external API. There is no telemetry or other network traffic.

- DeepComplete sends your API key in the `Authorization` header, the selected prefix and suffix, the model, and completion parameters to `deepcomplete.baseUrl`.
- In `manual` mode, this happens only when you explicitly trigger a completion. In `automatic` mode, it happens after typing pauses (500 ms by default).
- By default, at most 3,000 characters before the cursor and 1,000 characters after it are sent. Both limits are configurable, up to 200,000 characters each.
- Matching `excludedGlobs` files are never sent. The defaults cover common secret filenames, but sensitive content can exist in any file; review your settings and code before enabling automatic mode.
- Even when an extension is not listed, a bounded content check skips text windows containing NUL bytes, dense control characters, or excessive Unicode replacement characters.
- Files whose language is in `disabledLanguages` are skipped before any API key or network work.
- The API key is not written to settings, Settings Sync, or extension logs; it is read only from VS Code SecretStorage.
- When VS Code's `http.proxy` setting is configured, HTTPS requests are tunneled through HTTP/HTTPS proxies with optional proxy authentication; `http.noProxy` bypasses hosts. Proxy and target TLS validation follow `http.proxyStrictSSL`. SOCKS proxies are not supported and are reported as an error rather than silently bypassed.
- Raw HTTP error bodies are streamed with a size limit, stripped of ANSI/control characters, whitespace-normalized, and capped before being shown or logged.
- The extension is disabled in untrusted workspaces (`capabilities.untrustedWorkspaces.supported` is `false`). It supports virtual workspaces, but don't open untrusted repositories and enable the extension manually.

## Development

Development requires Node.js 24.5 or newer and pnpm 12.8.1 (declared as the package manager).

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm test
pnpm run test:integration
```

`pnpm test` runs the pure unit tests. `pnpm run test:integration` launches VS Code 1.85.0 by default; set `VSCODE_TEST_VERSION` to choose another version or set `VSCODE_EXECUTABLE_PATH` to use an installed VS Code executable. To run inside VS Code, open this folder and press `F5` to start an Extension Development Host.

## Package locally

```bash
pnpm run package
code --install-extension deepcomplete-0.8.0.vsix
```

After installing, reload VS Code and run **DeepComplete: Open Settings Menu**.

## Publish to the VS Code Marketplace

Create `.env` from `.env.example` and fill in your Marketplace token and publisher:

```bash
cp .env.example .env
```

Required keys:

```dotenv
VSCE_PERSONAL_ACCESS_TOKEN=your-vscode-marketplace-personal-access-token
VSCE_PUBLISHER=vladius
```

`VSCE_PUBLISHER` must match `publisher` in `package.json`; use your own Marketplace publisher ID if it differs. The publish script loads `.env` with `dotenv` and runs the pinned local `vsce` CLI. Validate the build without publishing:

```bash
pnpm run publish:vsce:dry
```

The dry run compiles and packages the extension into a temporary VSIX, then removes it. It does not check Marketplace authentication or whether the version already exists.

Publish the current package version:

```bash
pnpm run publish:vsce
```

You can pass normal `vsce publish` arguments after `--`, for example:

```bash
pnpm run publish:vsce -- patch
pnpm run publish:vsce -- --pre-release
```
