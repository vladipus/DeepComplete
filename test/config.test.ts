import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  ConfigurationReader,
  configurableSettingKeys,
  defaultExcludedGlobs,
  defaultSettings,
  readDeepCompleteSettings,
} from "../src/config";

interface Manifest {
  capabilities: {
    untrustedWorkspaces: { supported: boolean };
    virtualWorkspaces: boolean;
  };
  contributes: { configuration: { properties: Record<string, { default?: unknown; scope?: string }> } };
}

class TestConfiguration implements ConfigurationReader {
  public constructor(private readonly values: Record<string, unknown> = {}) {}

  public get<T>(key: string, defaultValue: T): T | undefined {
    return Object.prototype.hasOwnProperty.call(this.values, key) ? (this.values[key] as T) : defaultValue;
  }
}

function readManifest(): Manifest {
  const packageJsonPath = path.resolve(__dirname, "../..", "package.json");
  return JSON.parse(fs.readFileSync(packageJsonPath, "utf8")) as Manifest;
}

test("readDeepCompleteSettings returns defaults", () => {
  assert.deepEqual(readDeepCompleteSettings(new TestConfiguration()), defaultSettings);
});

test("readDeepCompleteSettings reads configured values", () => {
  const settings = readDeepCompleteSettings(
    new TestConfiguration({
      enabled: false,
      baseUrl: " https://example.test/beta/ ",
      model: " custom-fim-model ",
      maxTokens: 512,
      temperature: 0.4,
      triggerMode: "automatic",
      debounceMs: 100,
      timeoutMs: 3000,
      maxPrefixChars: 123,
      maxSuffixChars: 45,
      stopSequences: ["\n\n", "```", "", 42],
      excludedGlobs: ["**/*.secret", "", 42],
      disabledLanguages: ["Markdown", "Python", "", 42, "python"],
      disableInWorkspace: true,
    }),
  );

  assert.deepEqual(settings, {
    enabled: false,
    baseUrl: "https://example.test/beta/",
    model: "custom-fim-model",
    maxTokens: 512,
    temperature: 0.4,
    triggerMode: "automatic",
    debounceMs: 100,
    timeoutMs: 3000,
    maxPrefixChars: 123,
    maxSuffixChars: 45,
    stopSequences: ["\n\n", "```"],
    excludedGlobs: ["**/*.secret"],
    disabledLanguages: ["markdown", "python"],
    disableInWorkspace: true,
  });
});

test("readDeepCompleteSettings falls back to manual trigger mode", () => {
  const settings = readDeepCompleteSettings(new TestConfiguration({ triggerMode: "sometimes" }));

  assert.equal(settings.triggerMode, "manual");
});

test("readDeepCompleteSettings clamps numeric values and rejects wrong types", () => {
  const settings = readDeepCompleteSettings(
    new TestConfiguration({
      enabled: "yes",
      baseUrl: " ",
      model: 42,
      maxTokens: -25,
      temperature: 99,
      debounceMs: "soon",
      timeoutMs: -1,
      maxPrefixChars: Number.NaN,
      maxSuffixChars: 999999,
    }),
  );

  assert.equal(settings.enabled, true);
  assert.equal(settings.baseUrl, defaultSettings.baseUrl);
  assert.equal(settings.model, defaultSettings.model);
  assert.equal(settings.maxTokens, 1);
  assert.equal(settings.temperature, 2);
  assert.equal(settings.debounceMs, defaultSettings.debounceMs);
  assert.equal(settings.timeoutMs, 1000);
  assert.equal(settings.maxPrefixChars, defaultSettings.maxPrefixChars);
  assert.equal(settings.maxSuffixChars, 200000);
});

test("readDeepCompleteSettings rounds fractional integers", () => {
  const settings = readDeepCompleteSettings(new TestConfiguration({ maxTokens: 12.6, timeoutMs: 1500.4 }));

  assert.equal(settings.maxTokens, 13);
  assert.equal(settings.timeoutMs, 1500);
});

test("readDeepCompleteSettings enforces the API stop-sequence limits", () => {
  const sequences = ["x".repeat(513), ...Array.from({ length: 20 }, (_, index) => `stop-${index}`)];
  const settings = readDeepCompleteSettings(new TestConfiguration({ stopSequences: sequences }));

  assert.equal(settings.stopSequences.length, 16);
  assert.equal(settings.stopSequences[0], "stop-0");
  assert.equal(settings.stopSequences[15], "stop-15");
  assert.equal(settings.stopSequences.includes("x".repeat(513)), false);
});

test("readDeepCompleteSettings keeps an explicit empty exclusion list", () => {
  const settings = readDeepCompleteSettings(new TestConfiguration({ excludedGlobs: [] }));

  assert.deepEqual(settings.excludedGlobs, []);
});

test("defaultSettings matches package.json contributed defaults", () => {
  const packageJson = readManifest();
  const contributedDefaults = Object.fromEntries(
    Object.entries(packageJson.contributes.configuration.properties).map(([key, value]) => [
      key.replace("deepcomplete.", ""),
      value.default,
    ]),
  );

  assert.deepEqual(contributedDefaults, defaultSettings);
  assert.deepEqual(Object.keys(contributedDefaults).sort(), [...configurableSettingKeys].sort());
  assert.equal("apiKey" in contributedDefaults, false);
  assert.deepEqual(defaultExcludedGlobs, defaultSettings.excludedGlobs);
});

test("package.json prevents workspace setting overrides and untrusted-workspace activation", () => {
  const packageJson = readManifest();

  for (const [key, property] of Object.entries(packageJson.contributes.configuration.properties)) {
    const expectedScope = key === "deepcomplete.disableInWorkspace" ? "window" : "application";
    assert.equal(property.scope, expectedScope, `${key} should be ${expectedScope}-scoped`);
  }
  assert.equal(packageJson.capabilities.untrustedWorkspaces.supported, false);
  assert.equal(packageJson.capabilities.virtualWorkspaces, true);
});
