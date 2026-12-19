export const configurationSection = "deepcomplete";
export const legacyConfigurationSection = "deepseekFimAutocomplete";

export type TriggerMode = "automatic" | "manual";

export interface DeepCompleteSettings {
  enabled: boolean;
  baseUrl: string;
  model: string;
  maxTokens: number;
  temperature: number;
  triggerMode: TriggerMode;
  debounceMs: number;
  timeoutMs: number;
  maxPrefixChars: number;
  maxSuffixChars: number;
  stopSequences: string[];
  excludedGlobs: string[];
  disabledLanguages: string[];
  disableInWorkspace: boolean;
}

export const configurableSettingKeys: readonly (keyof DeepCompleteSettings)[] = [
  "enabled",
  "baseUrl",
  "model",
  "maxTokens",
  "temperature",
  "triggerMode",
  "debounceMs",
  "timeoutMs",
  "maxPrefixChars",
  "maxSuffixChars",
  "stopSequences",
  "excludedGlobs",
  "disabledLanguages",
  "disableInWorkspace",
];

export interface ConfigurationReader {
  get<T>(key: string, defaultValue: T): T | undefined;
}

export const defaultExcludedGlobs = [
  // Environment and credential-bearing dotfiles.
  "**/.env",
  "**/.env.*",
  "**/.envrc",
  "**/.flaskenv",
  "**/.npmrc",
  "**/.yarnrc.yml",
  "**/.netrc",
  "**/.pypirc",
  "**/.git-credentials",
  "**/.htpasswd",
  "**/.pgpass",
  "**/.my.cnf",
  "**/.s3cfg",
  "**/.boto",
  "**/.vault-token",
  "**/.terraformrc",
  "**/.bundle/config",
  "**/.gem/credentials",
  "**/.composer/auth.json",
  "**/.config/hub",
  "**/.cargo/credentials",
  "**/.cargo/credentials.toml",
  // Credential stores and cloud CLI configuration directories.
  "**/.git/**",
  "**/.ssh/**",
  "**/.gnupg/**",
  "**/.aws/**",
  "**/.azure/**",
  "**/.kube/**",
  "**/.docker/**",
  "**/.config/gcloud/**",
  "**/.config/gh/**",
  "**/secrets/**",
  "**/credentials/**",
  // Sensitive directory names anywhere in the path, including prefixed variants.
  "**/.secret/**",
  "**/.secrets/**",
  "**/.credentials/**",
  "**/secret/**",
  "**/credential/**",
  "**/password/**",
  "**/passwords/**",
  "**/keystore/**",
  "**/keystores/**",
  "**/keychain/**",
  "**/keychains/**",
  "**/keys/**",
  "**/.keys/**",
  "**/private-keys/**",
  "**/private_keys/**",
  "**/.password-store/**",
  "**/*{-,_,.}secrets/**",
  "**/*{-,_,.}credentials/**",
  "**/*{-,_,.}passwords/**",
  "**/*{-,_,.}keys/**",
  // Linux and macOS system configuration and key-store locations.
  "etc/**",
  "private/etc/**",
  "root/**",
  "boot/**",
  "proc/**",
  "sys/**",
  "dev/**",
  "run/secrets/**",
  "var/run/secrets/**",
  "var/log/**",
  "var/backups/**",
  "var/lib/**",
  "usr/local/etc/**",
  "**/Library/Keychains/**",
  // Windows system configuration, credential, DPAPI, crypto, and vault locations.
  "**/Windows/System32/config/**",
  "**/Windows/System32/drivers/etc/**",
  "**/Windows/System32/winevt/**",
  "**/Windows/System32/LogFiles/**",
  "**/Windows/ntds/**",
  "**/Windows/repair/**",
  "**/Windows/Minidump/**",
  "**/AppData/**/Microsoft/{Credentials,Protect,Crypto,Vault}/**",
  "**/ProgramData/Microsoft/{Crypto,Protect,Vault}/**",
  // Private keys, certificate stores, password databases, and VPN profiles.
  "**/*.pem",
  "**/*.key",
  "**/*.p12",
  "**/*.pfx",
  "**/*.p8",
  "**/*.jks",
  "**/*.keystore",
  "**/*.ppk",
  "**/*.gpg",
  "**/*.kdbx",
  "**/*.kdb",
  "**/*.psafe3",
  "**/*.ovpn",
  "**/*.mobileprovision",
  "**/*.provisionprofile",
  "**/*.keychain",
  "**/*.keychain-db",
  "**/id_rsa*",
  "**/id_dsa*",
  "**/id_ecdsa*",
  "**/id_ed25519*",
  "**/*.secret",
  "**/*.secrets",
  "**/*.token",
  "**/*.password",
  "**/*.pass",
  "**/*.credential",
  "**/*.credentials",
  "**/*.apikey",
  "**/*.api-key",
  "**/*.api_key",
  "**/*.tfvars",
  "**/*.tfvars.json",
  // Password, credential, secret, token, and API-key configuration names.
  "**/*{secret,secrets,credential,credentials,password,passwords,passwd,token,tokens,apikey,api-key,api_key,private-key,private_key,privatekey}*.{json,yaml,yml,toml,ini,conf,cfg,properties,xml,env,txt,csv}",
  "**/{auth,authn,oauth}.{json,yaml,yml,toml,ini,conf,cfg,properties,xml,env,txt}",
  "**/{service-account,service_account,serviceAccount}*.json",
  // Credential-related words in the filename itself, regardless of extension.
  "**/*pwd*",
  "**/*login*",
  "**/*keystore*",
  // Non-code documentation, data, config, and ignore files.
  "**/.gitignore",
  "**/.dockerignore",
  "**/.npmignore",
  "**/.eslintignore",
  "**/.prettierignore",
  "**/.editorconfig",
  "**/*.{md,markdown,mdx,rst,adoc,org,txt,text,log}",
  "**/*.{json,jsonc,json5,jsonl,ndjson,yaml,yml,toml,xml,ini,cfg,conf,properties,csv,tsv,reg,inf,pol,plist,lock}",
  // Binary, archive, media, executable, and document formats.
  "**/*.{exe,dll,so,dylib,o,obj,a,lib,class,jar,war,ear,pyc,pyo,pyd,wasm,node,bin,out,elf,ko,sys,msi,msix,appx,cab,deb,rpm,apk,ipa,dmg,pkg,iso,img,vhd,vhdx,vmdk,vdi,qcow2}",
  "**/*.{zip,tar,gz,tgz,bz2,xz,7z,rar,zst,lz4,whl,egg,nupkg,vsix}",
  "**/*.{png,jpg,jpeg,gif,bmp,ico,webp,tif,tiff,psd,heic,avif,raw,cr2,nef,dng,svg}",
  "**/*.{mp3,wav,flac,ogg,m4a,aac,mp4,mkv,avi,mov,wmv,webm,flv,m4v,mpg,mpeg}",
  "**/*.{woff,woff2,ttf,otf,eot}",
  "**/*.{pdf,doc,docx,xls,xlsx,ppt,pptx,odt,ods,odp,epub,mobi,swf}",
  "**/*.{der,cer,crt}",
  "**/*.{map,min.js,min.css}",
  // Crash dumps, backups, heap snapshots, trace captures, and SQL dumps.
  "**/*.{dump,dmp,mdmp,hdmp,core,coredump,stackdump,hprof,heapsnapshot,heap,etl,pdb,bak,har}",
  "**/*.dump.*",
  "**/*.dmp.*",
  "**/*.core.*",
  "**/core",
  "**/core.*",
  "**/*{dump,backup}*.sql",
  // Database and opaque data files.
  "**/*.{db,db3,sqlite,sqlite3,mdb,accdb,ldb,s3db,dbf,dat,pack,idx}",
  // Shell/database command history can contain pasted secrets.
  "**/.bash_history",
  "**/.zsh_history",
  "**/.psql_history",
  "**/.mysql_history",
  "**/.python_history",
];

export const defaultSettings: DeepCompleteSettings = {
  enabled: true,
  baseUrl: "https://api.deepseek.com/beta",
  model: "deepseek-flash",
  maxTokens: 64,
  temperature: 0.2,
  triggerMode: "manual",
  debounceMs: 500,
  timeoutMs: 10000,
  maxPrefixChars: 3000,
  maxSuffixChars: 1000,
  stopSequences: [],
  excludedGlobs: [...defaultExcludedGlobs],
  disabledLanguages: ["markdown", "plaintext", "log"],
  disableInWorkspace: false,
};

export function readDeepCompleteSettings(configuration: ConfigurationReader): DeepCompleteSettings {
  const triggerMode = readTriggerMode(configuration.get("triggerMode", defaultSettings.triggerMode));

  return {
    enabled: readBoolean(configuration.get("enabled", defaultSettings.enabled), defaultSettings.enabled),
    baseUrl: readNonEmptyString(configuration.get("baseUrl", defaultSettings.baseUrl), defaultSettings.baseUrl),
    model: readNonEmptyString(configuration.get("model", defaultSettings.model), defaultSettings.model),
    maxTokens: readBoundedInteger(
      configuration.get("maxTokens", defaultSettings.maxTokens),
      defaultSettings.maxTokens,
      1,
      4096,
    ),
    temperature: readBoundedNumber(
      configuration.get("temperature", defaultSettings.temperature),
      defaultSettings.temperature,
      0,
      2,
    ),
    triggerMode,
    debounceMs: readBoundedInteger(
      configuration.get("debounceMs", defaultSettings.debounceMs),
      defaultSettings.debounceMs,
      0,
      5000,
    ),
    timeoutMs: readBoundedInteger(
      configuration.get("timeoutMs", defaultSettings.timeoutMs),
      defaultSettings.timeoutMs,
      1000,
      120000,
    ),
    maxPrefixChars: readBoundedInteger(
      configuration.get("maxPrefixChars", defaultSettings.maxPrefixChars),
      defaultSettings.maxPrefixChars,
      0,
      200000,
    ),
    maxSuffixChars: readBoundedInteger(
      configuration.get("maxSuffixChars", defaultSettings.maxSuffixChars),
      defaultSettings.maxSuffixChars,
      0,
      200000,
    ),
    stopSequences: readStopSequences(configuration.get("stopSequences", defaultSettings.stopSequences)),
    excludedGlobs: readExcludedGlobs(
      configuration.get("excludedGlobs", defaultSettings.excludedGlobs),
      defaultSettings.excludedGlobs,
    ),
    disabledLanguages: readDisabledLanguages(
      configuration.get("disabledLanguages", defaultSettings.disabledLanguages),
      defaultSettings.disabledLanguages,
    ),
    disableInWorkspace: readBoolean(
      configuration.get("disableInWorkspace", defaultSettings.disableInWorkspace),
      defaultSettings.disableInWorkspace,
    ),
  };
}

function readBoolean(value: unknown, defaultValue: boolean): boolean {
  return typeof value === "boolean" ? value : defaultValue;
}

function readNonEmptyString(value: unknown, defaultValue: string): string {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : defaultValue;
}

function readBoundedNumber(value: unknown, defaultValue: number, minimum: number, maximum: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return defaultValue;
  }

  return Math.min(maximum, Math.max(minimum, value));
}

function readBoundedInteger(value: unknown, defaultValue: number, minimum: number, maximum: number): number {
  const numberValue = readBoundedNumber(value, defaultValue, minimum, maximum);
  return Math.round(numberValue);
}

function readTriggerMode(value: unknown): TriggerMode {
  return value === "automatic" ? "automatic" : "manual";
}

function readStopSequences(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const sequences: string[] = [];
  for (const item of value) {
    if (
      sequences.length < 16 &&
      typeof item === "string" &&
      item.length > 0 &&
      Buffer.byteLength(item, "utf8") <= 512
    ) {
      sequences.push(item);
    }
  }

  return sequences;
}

function readExcludedGlobs(value: unknown, defaultValue: string[]): string[] {
  if (!Array.isArray(value)) {
    return [...defaultValue];
  }

  return value
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .slice(0, 256);
}

function readDisabledLanguages(value: unknown, defaultValue: string[]): string[] {
  if (!Array.isArray(value)) {
    return [...defaultValue];
  }

  const languages = new Set<string>();
  for (const item of value) {
    if (typeof item === "string") {
      const normalized = item.trim().toLowerCase();
      if (normalized.length > 0) {
        languages.add(normalized);
      }
    }
    if (languages.size >= 100) {
      break;
    }
  }

  return [...languages];
}
