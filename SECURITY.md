# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| 0.5.x | Yes |
| 0.4.x and earlier | No |

Security fixes are applied to the latest released version.

## Reporting a Vulnerability

Please do not report security vulnerabilities through public GitHub issues.

Use GitHub's private vulnerability reporting for this repository:

https://github.com/vladipus/DeepComplete/security/advisories/new

Include the affected version, impact, reproduction steps, and any relevant logs. Remove API keys, source code, and other sensitive data before posting. Reports are reviewed on a best-effort basis; no response-time SLA is guaranteed.

## Security Model

- **API keys:** Stored with VS Code `SecretStorage`, scoped to the extension ID, and never written to `settings.json`, Settings Sync, or extension logs. Keys are entered through a masked VS Code input.
- **Configuration scope:** Endpoint, model, context, exclusions, and language settings are application-scoped. The only workspace-overridable setting is `deepcomplete.disableInWorkspace`, which can only turn the extension off.
- **Workspace Trust:** DeepComplete declares `untrustedWorkspaces.supported = false` and is disabled in Restricted Mode.
- **Network data:** Completion requests send the configured API key, selected prefix/suffix, model, and completion parameters to `deepcomplete.baseUrl`. There is no telemetry. **Test API Key** sends a small synthetic prompt rather than workspace content.
- **Forward proxy:** When `http.proxy` is configured, requests use HTTP/HTTPS proxies, `http.proxyAuthorization`, `http.noProxy`, and `http.proxyStrictSSL`. SOCKS proxy URLs are rejected rather than silently bypassed.
- **Local usage statistics:** Request counts, token totals, and estimated costs are stored only in VS Code's local extension state. They contain no prompts or source code.
- **Error output:** HTTP error bodies are read with a size limit, stripped of ANSI/control characters, normalized, and capped before display or logging.
- **Sensitive files:** Default glob exclusions (`excludedGlobs`) cover environment/credential dotfiles, SSH/GPG/cloud CLI folders, private keys and certificate stores, password databases, credential-like config names, service-account JSON, Terraform variable files, and shell/database histories. Any filename containing `pwd`, `login`, or `keystore` is excluded regardless of extension. Whole non-code extensions are also excluded by default: Markdown/RST/AsciiDoc/Org, text/log, JSON/JSONC/JSON5/JSONL, YAML/TOML/XML, INI/CFG/CONF/properties, CSV/TSV, registry/policy/setup files, plists, lockfiles, common ignore/editorconfig files, binary/archive/media/executable/document formats, databases, source maps, minified bundles, crash/core/heap dumps, backups, trace captures, and SQL dump/backup files. Sensitive directory names (`secrets`, `credentials`, `passwords`, `keys`, `keystore`, `keychain`, etc., including prefixed variants) and common Linux/macOS/Windows system configuration, credential, key-store, log, and backup locations are excluded by default too. A bounded content heuristic additionally skips windows with NUL bytes, dense control characters, or excessive Unicode replacement characters. When the active editor is protected, the status bar displays `DeepComplete · SENSITIVE` with an explanatory tooltip. Clicking that status item (or running the corresponding command) offers a modal-confirmed, in-memory override for that open document only; the override ends when the document closes, VS Code restarts, or the user revokes it. This intentionally bypasses sensitive-file protections for that document and may send sensitive content to the configured endpoint. Together with language exclusions they reduce accidental transmission, but they are best-effort and not a guarantee. Review your code and settings before using automatic mode.

## Out of Scope

- The correctness, safety, or licensing of AI-generated suggestions.
- Exposure caused by a compromised VS Code installation, operating system, extension host, or another extension with equivalent privileges.
- Data sent to a custom `baseUrl` that you explicitly configured.
- Vulnerabilities in third-party proxies or the remote DeepSeek service.
