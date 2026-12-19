# DeepComplete

DeepComplete is a small VS Code extension for inline autocomplete using DeepSeek's Fill-In-Middle (FIM) completion API. It is deliberately lightweight, has no runtime dependencies, and keeps its API key in VS Code SecretStorage.

## Links

- [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=vladius.deepcomplete)
- [GitHub repository](https://github.com/vladipus/DeepComplete)
- [Changelog](CHANGELOG.md)
- [Security policy](SECURITY.md)

## Origin and attribution

DeepComplete is a fork of [the original upstream project by lhr0909](https://github.com/lhr0909/deepseek-fim-autocomplete-vscode-extension), originally created by Simon Liang. The original repository is the upstream source for this fork. This fork is maintained at [vladipus/DeepComplete](https://github.com/vladipus/DeepComplete) and is distributed under the MIT License; see [LICENSE](LICENSE).

## Features

- Inline completions at the cursor, including virtual workspaces and notebook cells.
- API key stored in VS Code SecretStorage rather than settings.
- Manual-by-default triggering, with optional automatic suggestions after a configurable typing pause.
- Default sensitive-file protection covering credentials, private keys, environment files, system paths, non-code formats, binaries, and dump files.
- Explicit `SENSITIVE` status-bar state, plus a one-time per-document override for the current VS Code session.
- Settings menu with key testing, model and trigger-mode switching, an enable toggle, and local usage/cost statistics.
- Quick controls to pause for 15 minutes, disable for the current workspace, or exclude the active editor language.
- Automatic failure handling: authentication/configuration pauses and exponential backoff for transient failures, with `Retry-After` support.
- VS Code `http.proxy` support, including `http.proxyStrictSSL`, `http.proxyAuthorization`, and `http.noProxy`.
- Local per-model request/token/cache usage and estimated cost tracking.
- Unit tests, VS Code extension-host tests, linting, and CI.

## Requirements

- VS Code 1.85 or newer.
- A DeepSeek API key with access to the configured model. The default model is `deepseek-flash`.
- A trusted workspace. DeepComplete is disabled in Restricted Mode because it sends source context to an external API.

Virtual workspaces and notebook cells are supported.

## Setup

1. Install DeepComplete from the [Marketplace](https://marketplace.visualstudio.com/items?itemName=vladius.deepcomplete), or install a local VSIX as described under [Package locally](#package-locally).
2. Open **DeepComplete: Open Settings Menu** (or click the DeepComplete status-bar item) and choose **Set API Key**. The key is entered in a masked VS Code prompt and stored with SecretStorage, not in `settings.json`.
3. Optionally choose **Test API Key** to send one small synthetic request and verify the key, endpoint, and model.
4. Put the cursor in a file and press `Ctrl+Alt+Space` (`Cmd+Alt+Space` on macOS), or run **DeepComplete: Trigger Inline Completion**.

The settings menu also provides **Replace API Key**, **Clear API Key**, **Pause for 15 Minutes** / **Resume Requests**, **Workspace: Enabled/Disabled**, an active-language toggle, an enable toggle, trigger-mode and model selectors, **Usage & Cost**, and a link to extension settings. The 15-minute pause applies to the current window. The workspace opt-out is stored in workspace settings, and the language toggle updates `deepcomplete.disabledLanguages`.

On activation without a stored key, DeepComplete shows a warning with a **Set API Key** button. DeepComplete migrates supported settings from the legacy namespace and removes old keys when the previous extension is still registered. A plain-settings API key left by an older build is moved into SecretStorage. A key stored in SecretStorage by the previous extension ID cannot be transferred between extension IDs by VS Code, so it must be entered once after rebranding.

Switching to `automatic` mode from the menu requires an explicit privacy confirmation. Even in automatic mode, DeepComplete never bypasses sensitive-file protection unless you explicitly grant the temporary per-document override described below.

## Sensitive-file protection

Sensitive files are skipped before any API request in both manual and automatic modes. DeepComplete checks the document path and a bounded sample of its content before requesting a completion. Matching the block list is deterministic; the binary-content check is a best-effort heuristic.

### Default block list

`deepcomplete.excludedGlobs` is a case-insensitive glob list. It normalizes Windows path separators and supports `*`, `**`, `?`, character classes, and brace alternatives such as `{json,yaml}`. A user-supplied list replaces the defaults; `[]` disables the default path/name rules. The binary-content check remains active independently unless a per-document override is granted.

The built-in defaults cover:

- **Environment and credential files:** `.env`, `.env.*`, `.envrc`, `.flaskenv`, `.npmrc`, `.yarnrc.yml`, `.pypirc`, `.netrc`, `.git-credentials`, `.htpasswd`, `.pgpass`, `.my.cnf`, `.s3cfg`, `.boto`, `.vault-token`, `.terraformrc`, `.bundle/config`, `.gem/credentials`, `.composer/auth.json`, `.config/hub`, `.cargo/credentials*`.
- **Credential and cloud CLI folders:** `.git`, `.ssh`, `.gnupg`, `.aws`, `.azure`, `.kube`, `.docker`, `.config/gcloud`, `.config/gh`, `secrets`, `credentials`, `passwords`, `keys`, `keystore`, `keychain`, `private-keys`, and `.password-store`. Singular/dot variants and prefixed names such as `app-secrets`, `prod_credentials`, and `backup-keys` are covered too.
- **Keys, certificates, and password stores:** `.pem`, `.key`, `.p12`, `.pfx`, `.p8`, `.jks`, `.keystore`, `.ppk`, `.gpg`, `.kdbx`, `.kdb`, `.psafe3`, `.ovpn`, `.keychain*`, `.mobileprovision`, `.provisionprofile`, `id_rsa*`, `id_dsa*`, `id_ecdsa*`, `id_ed25519*`, and similar files.
- **Sensitive filenames:** any filename containing `pwd`, `login`, or `keystore` regardless of extension; config-like names containing `secret`, `credential`, `password`, `passwd`, `token`, `apikey`, `api-key`, `api_key`, `private-key`, `private_key`, or `privatekey`; exact `auth`, `authn`, and `oauth` config names; service-account JSON; Terraform `*.tfvars` and `*.tfvars.json`.
- **Non-code formats:** Markdown/RST/AsciiDoc/Org; text and log files; JSON/JSONC/JSON5/JSONL/NDJSON; YAML/TOML/XML; INI/CFG/CONF/properties; CSV/TSV; Windows `.reg`, `.inf`, `.pol`; plists; lockfiles; common ignore files and `.editorconfig`.
- **Binary and generated files:** executable/library/object files, archives, images, audio/video, fonts, PDF/Office documents, certificates, source maps, `.min.js`/`.min.css` bundles, and databases.
- **Dumps and backups:** `.dump`, `.dmp`, `.mdmp`, `.hdmp`, `.core`, `.coredump`, `.stackdump`, `.hprof`, `.heapsnapshot`, `.heap`, `.etl`, `.pdb`, `.bak`, `.har`; compound forms like `*.dump.*`, `*.dmp.*`, and `*.core.*`; `core`/`core.*`; SQL dump and backup filenames.
- **System locations:** Linux/macOS `/etc`, `/private/etc`, `/root`, `/boot`, `/proc`, `/sys`, `/dev`, `/usr/local/etc`, `/var/log`, `/var/lib`, `/var/backups`, `/run/secrets`, `/var/run/secrets`, and `Library/Keychains`; Windows `System32/config`, `System32/drivers/etc`, `System32/winevt`, `System32/LogFiles`, `ntds`, `repair`, `Minidump`, and Microsoft `Credentials`, `Protect`, `Crypto`, and `Vault` stores under `AppData` and `ProgramData`.

The complete default array is visible in VS Code Settings under `deepcomplete.excludedGlobs` and in [package.json](package.json). File exclusions are a safety net, not a guarantee: sensitive content can exist in any file, so review your settings before enabling automatic mode.

### Binary-content guard

Even when an extension is not listed, DeepComplete samples the document and skips a request if the text contains NUL bytes, a high proportion of non-whitespace control characters, or excessive Unicode replacement characters. The status-bar check samples bounded regions from the start and end of the document; the provider also checks the actual bounded context window around the cursor before sending.

### Status-bar status and temporary override

When the active editor is protected, the status bar shows `$(lock) DeepComplete · SENSITIVE`. Its tooltip explains why the file is skipped and how to adjust the settings.

You can grant a one-time override for that open document:

- Click the DeepComplete status-bar item to open the settings menu, then choose **Allow SENSITIVE File for This Session**. You can also run **DeepComplete: Allow Sensitive File for This Session** from the Command Palette.
- Read the modal warning and choose **Allow for This File**. The warning explains that the override bypasses sensitive-file protections for this file and may send sensitive content to the configured endpoint.
- The status bar then shows `$(unlock) DeepComplete · SENSITIVE OVERRIDE`, and requests are allowed for that document in both manual and automatic modes.
- Open the settings menu and choose **Restore SENSITIVE File Protection**, or run **DeepComplete: Revoke Sensitive File Allowance**, to restore protection immediately.

The override is held only in memory and is keyed to the open document. Switching tabs does not clear it while the document stays open. It expires when the document is closed or VS Code restarts; it is never written to settings. Other sensitive documents remain protected. A manual-trigger exclusion warning also offers **Allow for This File**, which applies the same per-document override.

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

Endpoint, context, model, credential-adjacent, and language settings are **application-scoped**, so workspace settings cannot change the endpoint or expand what is transmitted. The base URL must be an absolute HTTPS URL; HTTP is accepted only for `localhost`, `127.0.0.1`, and `[::1]`. Provide the API base without `/completions`; the extension appends it.

- `deepcomplete.disabledLanguages` defaults to `markdown`, `plaintext`, and `log`. Language IDs are matched case-insensitively; toggle the active editor's language from the settings menu or edit the list directly.
- `deepcomplete.disableInWorkspace` is the single workspace-overridable setting, scoped to the window. Workspace settings can use it to turn DeepComplete off for that workspace, but cannot enable DeepComplete, alter its endpoint, or change its credentials.
- `deepcomplete.stopSequences` accepts up to 16 non-empty sequences (512 UTF-8 bytes each).
- The default model is the lower-cost `deepseek-flash`. Set `deepcomplete.model` to `deepseek-v4-pro` if preferred.
- Default context limits send at most 3,000 characters before the cursor and 1,000 characters after it. Both are configurable up to 200,000 characters each.

## Usage and cost

**DeepComplete: Open Settings Menu → Usage & Cost** shows local statistics for successful API responses: request count, input/output tokens, cache-hit percentage, and estimated spend per model. The counters are stored only in VS Code's local extension state and are never sent anywhere; use **Reset Usage Counters** to clear them.

Costs are estimates based on DeepSeek list prices at the time of each request, using the published peak/off-peak schedule (weekday peak windows in UTC) and excluding Chinese public holidays. Custom endpoints, price changes, failed requests, and rate limits can make the real bill differ. The built-in price table covers `deepseek-flash` and `deepseek-v4-pro`; unknown models still show token counts but no cost estimate.

## Privacy and data flow

DeepComplete sends source text to an external API. There is no telemetry or other network traffic.

- DeepComplete sends your API key in the `Authorization` header, the selected prefix and suffix, the model, and completion parameters to `deepcomplete.baseUrl`.
- In `manual` mode, this happens only when you explicitly trigger a completion. In `automatic` mode, it happens after typing pauses (500 ms by default).
- By default, at most 3,000 characters before the cursor and 1,000 characters after it are sent. Both limits are configurable, up to 200,000 characters each.
- Matching `excludedGlobs` files and binary-looking context are normally never sent. A confirmed per-document override explicitly allows sending that file until it is closed, VS Code restarts, or the override is revoked. DeepComplete's default block list is a safety net, not a guarantee.
- Files whose language is in `disabledLanguages` are skipped before any API key or network work.
- The API key is not written to settings, Settings Sync, or extension logs; it is read only from VS Code SecretStorage.
- When VS Code's `http.proxy` setting is configured, HTTPS requests are tunneled through HTTP/HTTPS proxies with optional proxy authentication; `http.noProxy` bypasses hosts. Proxy and target TLS validation follow `http.proxyStrictSSL`. SOCKS proxies are not supported and are reported as an error rather than silently bypassed.
- Raw HTTP error bodies are streamed with a size limit, stripped of ANSI/control characters, whitespace-normalized, and capped before being shown or logged.
- Usage counters contain no prompts or source code. They are stored locally and can be reset from the menu.
- The extension is disabled in untrusted workspaces (`capabilities.untrustedWorkspaces.supported` is `false`). It supports virtual workspaces, but do not open untrusted repositories and enable the extension manually.

## Development

Development requires Node.js 24.5 or newer and pnpm 12.8.1 (declared as the package manager).

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm test
pnpm run test:integration
```

`pnpm test` runs the pure unit tests. `pnpm run test:integration` launches VS Code 1.85.0 by default; set `VSCODE_TEST_VERSION` to choose another version, or set `VSCODE_EXECUTABLE_PATH` to use an installed VS Code executable. CI runs extension-host tests on both VS Code 1.85.0 and current stable. To debug interactively, open this folder in VS Code and press `F5` to start an Extension Development Host.

## Package locally

```bash
pnpm run package
code --install-extension deepcomplete-0.8.4.vsix
```

After installing, reload VS Code and run **DeepComplete: Open Settings Menu**.

## Publishing (maintainers)

### Automated trusted publishing

Pushing a matching `v*` tag runs `.github/workflows/release.yml`. It verifies that the tag matches `package.json`, runs lint/tests, packages the VSIX, creates the GitHub release, and then publishes to the Visual Studio Marketplace using GitHub Actions OIDC (`vsce publish --oidc`). The Marketplace job requests `id-token: write`; no Marketplace PAT or repository secret is used.

One-time setup: on the [Marketplace publisher management page](https://marketplace.visualstudio.com/manage/publishers/vladius), open **Trusted Publishing**, expand **Create**, and save a policy with:

- **Policy name:** `DeepComplete release` (any descriptive name)
- **Repository owner:** `vladipus`
- **Repository:** `DeepComplete`
- **Workflow:** `release.yml`
- **Environment:** leave blank

The first successful OIDC token exchange activates the policy. A new release requires a new tag/version; pushing an existing tag does not rerun the workflow.

### Manual PAT fallback

Create `.env` from `.env.example` and fill in your Marketplace token and publisher. Do not commit `.env`; it is ignored by Git.

```bash
cp .env.example .env
```

Required keys:

```dotenv
VSCE_PERSONAL_ACCESS_TOKEN=your-vscode-marketplace-personal-access-token
VSCE_PUBLISHER=vladius
```

`VSCE_PUBLISHER` must match `publisher` in `package.json`. The publish script loads `.env` with `dotenv` and runs the pinned local `vsce` CLI. Validate the build without publishing:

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

GitHub releases are produced by pushing a `v*` tag. The release workflow verifies that the tag matches `package.json`, runs lint/tests, packages the VSIX, and creates the GitHub release with the VSIX attached.
