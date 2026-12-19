import assert from "node:assert/strict";
import test from "node:test";
import { defaultExcludedGlobs } from "../src/config";
import { isPathExcluded } from "../src/pathExclusions";

test("default exclusions catch common secret files at any depth", () => {
  for (const filePath of [
    ".env",
    "project/.env",
    "project/.env.local",
    "certs/server.pem",
    "certs/server.PEM",
    "keys/private.key",
    "certs/bundle.p12",
    "ssh/id_rsa",
    "ssh/id_ed25519",
    ".npmrc",
    "home/.netrc",
    "home/.aws/credentials",
    ".envrc",
    ".flaskenv",
    ".pypirc",
    ".git-credentials",
    ".htpasswd",
    ".pgpass",
    ".my.cnf",
    ".s3cfg",
    ".boto",
    ".vault-token",
    ".terraformrc",
    ".bundle/config",
    ".gem/credentials",
    ".composer/auth.json",
    ".config/hub",
    ".cargo/credentials",
    ".cargo/credentials.toml",
    "repo/.git/config",
    "home/.ssh/id_ed25519",
    "home/.ssh/id_rsa.pub",
    "home/.gnupg/private-keys-v1.d/abc.key",
    "home/.aws/config",
    "home/.azure/msal_token_cache.json",
    "home/.kube/config",
    "home/.docker/config.json",
    "home/.config/gcloud/application_default_credentials.json",
    "home/.config/gh/hosts.yml",
    "secrets/app.yaml",
    "credentials/login.txt",
    "certs/client.pfx",
    "certs/auth.p8",
    "keystore.jks",
    "keystore.keystore",
    "ssh/bastion.ppk",
    "backup.gpg",
    "vault/passwords.kdbx",
    "vault/passwords.kdb",
    "vault/passwords.psafe3",
    "vpn/corp.ovpn",
    "profiles/app.mobileprovision",
    "profiles/app.provisionprofile",
    "login.keychain",
    "login.keychain-db",
    "ssh/id_dsa",
    "ssh/id_ecdsa",
    "ssh/id_ed25519.pub",
    "state.secret",
    "state.secrets",
    "session.token",
    "state.password",
    "state.pass",
    "state.credential",
    "state.credentials",
    "state.apikey",
    "state.api-key",
    "state.api_key",
    "infra/prod.tfvars",
    "infra/prod.tfvars.json",
    "config/client_secret_123.json",
    "deploy/API_TOKEN.yaml",
    "config/passwords.txt",
    "settings/db-credentials.ini",
    "config/tokens.csv",
    "auth.json",
    "oauth.yaml",
    "authn.ini",
    "service-account-prod.json",
    "serviceAccount.json",
    "service_account_dev.json",
    "pwd.txt",
    "src/pwd.ts",
    "scripts/change-pwd.sh",
    "config/userPwdManager.ts",
    "login.ts",
    "src/login-form.tsx",
    "auth/userLoginHelper.js",
    "LOGIN.json",
    "src/keystore.ts",
    "tools/keystore-generator.js",
    "src/KeyStoreLoader.java",
    "README.md",
    "docs/guide.markdown",
    "docs/page.mdx",
    "docs/spec.rst",
    "docs/manual.adoc",
    "docs/notes.org",
    "notes.txt",
    "notes.text",
    "logs/app.log",
    "config/settings.json",
    "tsconfig.jsonc",
    ".vscode/settings.json5",
    "data/events.jsonl",
    "data/events.ndjson",
    "config/app.yaml",
    "docker-compose.yml",
    "Cargo.toml",
    "config/app.xml",
    "config/app.ini",
    "setup.cfg",
    "nginx.conf",
    "gradle.properties",
    "data/export.csv",
    "data/export.tsv",
    "registry/app.reg",
    "driver/setup.inf",
    "policy/security.pol",
    "config/Info.plist",
    "package-lock.json",
    "yarn.lock",
    ".gitignore",
    ".dockerignore",
    ".npmignore",
    ".eslintignore",
    ".prettierignore",
    ".editorconfig",
    ".bash_history",
    ".zsh_history",
    ".psql_history",
    ".mysql_history",
    ".python_history",
  ]) {
    assert.equal(isPathExcluded(filePath, defaultExcludedGlobs), true, filePath);
  }
});

test("default exclusions do not block ordinary source files", () => {
  for (const filePath of [
    "src/index.ts",
    "src/environment.ts",
    "src/credentials.ts",
    "src/token.ts",
    "src/password-manager.ts",
    "src/apiKey.ts",
    "src/secrets.ts",
    "src/config.ts",
    "src/app.tsx",
    "src/app.css",
    "index.html",
    "src/schema.graphql",
    "src/main.py",
    "src/main.go",
    "src/main.rs",
    "src/query.sql",
  ]) {
    assert.equal(isPathExcluded(filePath, defaultExcludedGlobs), false, filePath);
  }
});

test("exclusions normalize Windows separators and leading relative markers", () => {
  assert.equal(isPathExcluded("C:\\repo\\.aws\\credentials", ["**/.aws/credentials"]), true);
  assert.equal(isPathExcluded("./src/private.secret", ["**/*.secret"]), true);
  assert.equal(isPathExcluded("/home/user/private.secret", ["**/*.secret"]), true);
});

test("exclusions support single-segment wildcards and character classes", () => {
  assert.equal(isPathExcluded("src/file-3.txt", ["**/file-[0-9].txt"]), true);
  assert.equal(isPathExcluded("src/file-x.txt", ["**/file-[0-9].txt"]), false);
  assert.equal(isPathExcluded("src/a/b.txt", ["src/*.txt"]), false);
  assert.equal(isPathExcluded("src/abc.txt", ["src/???.txt"]), true);
});

test("exclusions support brace alternatives", () => {
  assert.equal(isPathExcluded("config/prod.json", ["**/*.{json,yaml}"]), true);
  assert.equal(isPathExcluded("config/prod.yaml", ["**/*.{json,yaml}"]), true);
  assert.equal(isPathExcluded("config/prod.ini", ["**/*.{json,yaml}"]), false);
  assert.equal(
    isPathExcluded("config/client_secret.json", [
      "**/*{secret,credential,password}*.{json,yaml}",
    ]),
    true,
  );
  assert.equal(
    isPathExcluded("src/client_secret.ts", ["**/*{secret,credential,password}*.{json,yaml}"]),
    false,
  );
});

test("exclusions ignore blank patterns and tolerate malformed patterns", () => {
  assert.equal(isPathExcluded("src/index.ts", ["", "   "]), false);
  assert.equal(isPathExcluded("[unterminated", ["[unterminated"]), true);
});
