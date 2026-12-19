import assert from "node:assert/strict";
import test from "node:test";
import { apiKeySecretKey, SecretStore } from "../src/apiKeyStorage";
import { GlobalConfigurationAdapter, migrateLegacyConfiguration } from "../src/legacyMigration";

class MemorySecretStore implements SecretStore {
  public readonly values = new Map<string, string>();
  public storeCalls = 0;

  public async get(key: string): Promise<string | undefined> {
    return this.values.get(key);
  }

  public async store(key: string, value: string): Promise<void> {
    this.storeCalls += 1;
    this.values.set(key, value);
  }

  public async delete(key: string): Promise<void> {
    this.values.delete(key);
  }
}

class TestGlobalConfiguration implements GlobalConfigurationAdapter {
  public constructor(public readonly values: Record<string, unknown> = {}) {}

  public getGlobalValue(key: string): unknown {
    return Object.prototype.hasOwnProperty.call(this.values, key) ? this.values[key] : undefined;
  }

  public async setGlobalValue(key: string, value: unknown): Promise<void> {
    this.values[key] = value;
  }

  public async clearGlobalValue(key: string): Promise<void> {
    delete this.values[key];
  }
}

test("migrates old DeepSeek FIM settings and removes the old keys", async () => {
  const secrets = new MemorySecretStore();
  const legacy = new TestGlobalConfiguration({
    model: "deepseek-v4-pro",
    debounceMs: 1000,
    triggerMode: "automatic",
  });
  const current = new TestGlobalConfiguration();

  const summary = await migrateLegacyConfiguration(secrets, legacy, current);

  assert.deepEqual(summary.migratedSettings.sort(), ["debounceMs", "model", "triggerMode"]);
  assert.equal(summary.migratedApiKeySetting, false);
  assert.equal(current.getGlobalValue("model"), "deepseek-v4-pro");
  assert.equal(current.getGlobalValue("debounceMs"), 1000);
  assert.equal(current.getGlobalValue("triggerMode"), "automatic");
  assert.deepEqual(legacy.values, {});
});

test("keeps an explicitly configured new setting and still removes the old one", async () => {
  const secrets = new MemorySecretStore();
  const legacy = new TestGlobalConfiguration({ model: "deepseek-v4-pro", maxTokens: 512 });
  const current = new TestGlobalConfiguration({ model: "deepseek-flash" });

  const summary = await migrateLegacyConfiguration(secrets, legacy, current);

  assert.deepEqual(summary.migratedSettings, ["maxTokens"]);
  assert.equal(current.getGlobalValue("model"), "deepseek-flash");
  assert.equal(current.getGlobalValue("maxTokens"), 512);
  assert.deepEqual(legacy.values, {});
});

test("moves a legacy plain-settings API key into SecretStorage", async () => {
  const secrets = new MemorySecretStore();
  const legacy = new TestGlobalConfiguration({ apiKey: "  sk-legacy  " });
  const current = new TestGlobalConfiguration();

  const summary = await migrateLegacyConfiguration(secrets, legacy, current);

  assert.equal(summary.migratedApiKeySetting, true);
  assert.equal(secrets.values.get(apiKeySecretKey), "sk-legacy");
  assert.deepEqual(legacy.values, {});
});

test("does not overwrite an existing SecretStorage key while clearing the legacy setting", async () => {
  const secrets = new MemorySecretStore();
  secrets.values.set(apiKeySecretKey, "sk-current");
  const legacy = new TestGlobalConfiguration({ apiKey: "sk-legacy" });
  const current = new TestGlobalConfiguration();

  const summary = await migrateLegacyConfiguration(secrets, legacy, current);

  assert.equal(summary.migratedApiKeySetting, false);
  assert.equal(secrets.values.get(apiKeySecretKey), "sk-current");
  assert.equal(secrets.storeCalls, 0);
  assert.deepEqual(legacy.values, {});
});

test("migration is a no-op when there is no legacy configuration", async () => {
  const secrets = new MemorySecretStore();
  const summary = await migrateLegacyConfiguration(
    secrets,
    new TestGlobalConfiguration(),
    new TestGlobalConfiguration(),
  );

  assert.deepEqual(summary, { migratedSettings: [], migratedApiKeySetting: false });
  assert.equal(secrets.storeCalls, 0);
});

test("migration still copies settings when VS Code rejects removing unregistered legacy keys", async () => {
  const secrets = new MemorySecretStore();
  const legacyValues = { model: "deepseek-v4-pro" };
  const legacy: GlobalConfigurationAdapter = {
    getGlobalValue: (key) => legacyValues[key as keyof typeof legacyValues],
    async setGlobalValue() {},
    async clearGlobalValue() {
      throw new Error("not a registered configuration");
    },
  };
  const current = new TestGlobalConfiguration();

  const summary = await migrateLegacyConfiguration(secrets, legacy, current);

  assert.deepEqual(summary.migratedSettings, ["model"]);
  assert.equal(current.getGlobalValue("model"), "deepseek-v4-pro");
});
