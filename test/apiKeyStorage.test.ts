import assert from "node:assert/strict";
import test from "node:test";
import { apiKeySecretKey, readStoredApiKey } from "../src/apiKeyStorage";

test("the API key SecretStorage key uses the DeepComplete namespace", () => {
  assert.equal(apiKeySecretKey, "deepcomplete.apiKey");
});

test("readStoredApiKey trims a stored key", async () => {
  const stored = new Map<string, string>([[apiKeySecretKey, "  sk-stored  "]]);
  const secrets = {
    async get(key: string): Promise<string | undefined> {
      return stored.get(key);
    },
  };

  assert.equal(await readStoredApiKey(secrets), "sk-stored");
});

test("readStoredApiKey returns an empty string when no key is stored", async () => {
  const secrets = {
    async get(): Promise<string | undefined> {
      return undefined;
    },
  };

  assert.equal(await readStoredApiKey(secrets), "");
});
