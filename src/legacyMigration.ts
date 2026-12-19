import { apiKeySecretKey, normalizeApiKey, readStoredApiKey, SecretStore } from "./apiKeyStorage";
import { configurableSettingKeys } from "./config";

export interface GlobalConfigurationAdapter {
  getGlobalValue(key: string): unknown;
  setGlobalValue(key: string, value: unknown): PromiseLike<void>;
  clearGlobalValue(key: string): PromiseLike<void>;
}

export interface LegacyMigrationSummary {
  migratedSettings: string[];
  migratedApiKeySetting: boolean;
}

export async function migrateLegacyConfiguration(
  secrets: Pick<SecretStore, "get" | "store">,
  legacyConfiguration: GlobalConfigurationAdapter,
  currentConfiguration: GlobalConfigurationAdapter,
): Promise<LegacyMigrationSummary> {
  const migratedSettings: string[] = [];

  for (const key of configurableSettingKeys) {
    const legacyValue = legacyConfiguration.getGlobalValue(key);
    if (legacyValue === undefined) {
      continue;
    }

    if (currentConfiguration.getGlobalValue(key) === undefined) {
      await currentConfiguration.setGlobalValue(key, legacyValue);
      migratedSettings.push(key);
    }

    await clearLegacyValue(legacyConfiguration, key);
  }

  let migratedApiKeySetting = false;
  const legacyApiKeyValue = legacyConfiguration.getGlobalValue("apiKey");
  if (legacyApiKeyValue !== undefined) {
    const legacyApiKey = normalizeApiKey(legacyApiKeyValue);
    const storedApiKey = await readStoredApiKey(secrets);

    if (legacyApiKey.length > 0 && storedApiKey.length === 0) {
      await secrets.store(apiKeySecretKey, legacyApiKey);
      migratedApiKeySetting = true;
    }

    await clearLegacyValue(legacyConfiguration, "apiKey");
  }

  return { migratedSettings, migratedApiKeySetting };
}

async function clearLegacyValue(configuration: GlobalConfigurationAdapter, key: string): Promise<void> {
  try {
    await configuration.clearGlobalValue(key);
  } catch {
    // VS Code rejects edits to settings whose contributing extension is no longer installed.
    // The values have already been copied to the new namespace, so an orphaned legacy key is harmless.
  }
}
