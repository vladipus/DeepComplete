# Changelog

All notable changes to DeepComplete are documented in this file. The project uses [Semantic Versioning](https://semver.org/) and [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) conventions.

## [0.8.4] - 2026-12-20

### Fixed

- Clicking the DeepComplete status-bar item now always opens the settings dropdown again, including while the active file is `SENSITIVE` or has an active override.

### Changed

- Moved sensitive-file allow/revoke actions into the settings menu: **Allow SENSITIVE File for This Session** for protected files and **Restore SENSITIVE File Protection** while an override is active. The Command Palette commands remain available.

## [0.8.3] - 2026-12-20

### Added

- GitHub Actions trusted publishing job for the Visual Studio Marketplace using OIDC (`vsce publish --oidc`) and a tag-driven release workflow.
- Documented one-time Marketplace Trusted Publishing policy fields and the separate manual PAT fallback.

## [0.8.2] - 2026-12-20

### Fixed

- The README branding test now accepts both LF and CRLF line endings, fixing the Windows CI unit-test job.

## [0.8.1] - 2026-12-20

### Changed

- Rewrote the README for the public release: current feature list, setup steps, structured sensitive-file defaults, binary-content guard, temporary override behavior, settings, privacy/data-flow notes, development, and publishing instructions.
- Corrected privacy wording to note that a confirmed per-document override explicitly permits sending that file.

## [0.8.0] - 2026-12-20

### Added

- One-time per-document sensitive-file override for the current VS Code session. Click the `SENSITIVE` status-bar item or run **DeepComplete: Allow Sensitive File for This Session**, confirm the warning, and requests are permitted for that open document.
- While overridden, the status bar shows `SENSITIVE OVERRIDE`; clicking it or running **DeepComplete: Revoke Sensitive File Allowance** restores protection immediately.
- The manual-trigger exclusion warning now includes **Allow for This File**.

### Security

- Overrides are held only in memory, are keyed to one open document, and expire when that document closes or VS Code restarts. They bypass both path and binary-content sensitive-file guards for that document only.

## [0.7.1] - 2026-12-20

### Security

- Expanded sensitive-directory defaults to catch `secret(s)`, `credential(s)`, `password(s)`, `keys`, `keystore(s)`, `keychain(s)`, `private-keys`, dotfile variants, and prefixed names such as `app-secrets` or `prod_credentials`.
- Added default protections for common Linux/macOS system config locations (`/etc`, `/root`, `/var/log`, `/var/lib`, `/run/secrets`, `Library/Keychains`, etc.) and Windows registry/credential locations (`System32\config`, `drivers\etc`, `ntds`, `Minidump`, Microsoft Credentials/Protect/Crypto/Vault stores under AppData and ProgramData).
- Matching system or directory paths now also show the status-bar `SENSITIVE` indicator through the shared document guard.

## [0.7.0] - 2026-12-20

### Added

- Status bar shows `$(lock) DeepComplete · SENSITIVE` when the active editor matches `excludedGlobs` or contains binary-looking content.
- The sensitive-file tooltip explains that manual and automatic requests are skipped and how to adjust `excludedGlobs`.

## [0.6.3] - 2026-12-20

### Security

- Added default exclusions for executable/library/object files, archives, images, audio/video, fonts, Office/PDF documents, databases, source maps, and minified bundles.
- Added default dump/backup exclusions for crash dumps, core dumps, heap snapshots, trace captures, `.bak` files, and SQL dump/backup files.
- Added a bounded content heuristic that skips windows with NUL bytes, dense control characters, or excessive Unicode replacement characters even when the filename is not on the block list.

## [0.6.2] - 2026-12-20

### Security

- Default exclusions now skip any filename containing `pwd`, `login`, or `keystore`, regardless of extension or directory depth (case-insensitive).

## [0.6.1] - 2026-12-20

### Security

- Default file exclusions now skip whole non-code file types: Markdown/RST/AsciiDoc/Org, text/log, JSON-family, YAML/TOML/XML, INI/CFG/CONF/properties, CSV/TSV, Windows `.reg`/`.inf`/`.pol`, plists, lockfiles, and common ignore/editorconfig files.
- These defaults remain fully replaceable by user-supplied `excludedGlobs`.

## [0.6.0] - 2026-12-20

### Added

- Expanded default sensitive-file block list covering credential dotfiles, cloud CLI folders, private keys, certificate stores, password databases, credential-like configuration filenames, service-account JSON, Terraform variable files, and shell/database histories.
- Brace-alternative glob matching (`{json,yaml}`, etc.) for compact exclusion patterns.

### Security

- More sensitive files are excluded from both automatic and manual completion requests by default.

## [0.5.5] - 2026-12-20

### Added

- `SECURITY.md` describing supported versions, private vulnerability reporting, and the extension security model.
- Tag-driven GitHub release workflow that verifies the tag against `package.json`, runs checks, packages the VSIX, and creates a GitHub release.
- Expanded tests for startup notification actions, status-bar state precedence, and API failure backoff.

### Changed

- CI now runs extension-host tests against both the minimum supported VS Code `1.85.0` and current stable.
- Added an explicit fork copyright line for Vladislav Dmitrievich Turbanov alongside the original MIT copyright.
- Versioned release documentation and changelog.

## [0.5.4] - 2026-12-20

### Changed

- Removed the former product title from README attribution and migration prose while preserving the upstream repository link.

## [0.5.3] - 2026-12-20

### Fixed

- Enabled/disabled menu toggle now uses visible check and close codicons.

## [0.5.2] - 2026-12-20

### Changed

- More conservative defaults: `debounceMs` 500, `timeoutMs` 10000, `maxTokens` 64, `maxPrefixChars` 3000, and `maxSuffixChars` 1000.

## [0.5.1] - 2026-12-20

### Changed

- Adopted the new DeepComplete artwork as a 256×256 RGBA extension icon.

## [0.5.0] - 2026-12-20

### Added

- Compact status bar state (`DeepComplete · Flash · Auto`) with token/spend usage in its tooltip.
- Fifteen-minute pause, per-workspace opt-out, and active-language toggles in the settings menu.
- VS Code `http.proxy`, `http.proxyStrictSSL`, `http.proxyAuthorization`, and `http.noProxy` support for HTTP/HTTPS proxies.
- Per-language exclusions with `markdown`, `plaintext`, and `log` disabled by default.

### Security

- Raw HTTP error bodies are streamed with a size limit, stripped of ANSI/control characters, normalized, and capped before display or logging.

## [0.4.0] - 2026-12-20

### Added

- Local Usage & Cost dashboard with per-model tokens, cache-hit percentage, estimated spend, and reset controls.
- Test API Key, enable/disable switch, and model selector in the settings menu.
- Automatic failure handling: auth/config pauses and exponential backoff for rate limits, server, and network errors, respecting `Retry-After`.

### Security

- HTTP failure status and `Retry-After` metadata are preserved; error bodies are capped and sanitized.

## [0.3.1] - 2026-12-20

### Added

- Activation-time warning with a **Set API Key** button when no DeepSeek API key is stored.

## [0.3.0] - 2026-12-20

### Changed

- Rebranded to **DeepComplete** with a new extension ID, command namespace, settings namespace, icon, and documentation.
- Migrated legacy settings from the previous namespace to `deepcomplete.*`.

## [0.2.1] - 2026-12-20

### Changed

- Switched the default model from `deepseek-v4-pro` to the lower-cost `deepseek-flash`.

## [0.2.0] - 2026-12-20

### Added

- Dedicated native VS Code settings menu with key management, trigger-mode selection, and links to extension settings.

## [0.1.0] - 2026-12-20

### Added

- API key moved to VS Code SecretStorage with Set/Clear commands and migration from plain settings.
- Application-scoped settings, HTTPS/endpoint validation, Workspace Trust capability, manual-by-default triggering, and sensitive-file exclusions.
- Correct handling of `selectedCompletionInfo`, virtual-workspace/notebook document schemes, and bounded document reads.
- Status bar states, native publish-script fix, real publish dry-run, linting, CI, and expanded unit/integration tests.

### Security

- Removed the API key from ordinary settings and limited workspace influence over endpoint configuration.

## [0.0.3] - 2026-06-04

### Added

- Upstream baseline: DeepSeek FIM autocomplete extension, status bar spinner, publishing setup, and icon.
