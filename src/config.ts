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
  "**/.env",
  "**/.env.*",
  "**/*.pem",
  "**/*.key",
  "**/*.p12",
  "**/id_rsa",
  "**/id_ed25519",
  "**/.npmrc",
  "**/.netrc",
  "**/.aws/credentials",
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
