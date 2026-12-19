export const apiKeySecretKey = "deepcomplete.apiKey";

export interface SecretStore {
  get(key: string): PromiseLike<string | undefined>;
  store(key: string, value: string): PromiseLike<void>;
  delete(key: string): PromiseLike<void>;
}

export function normalizeApiKey(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function readStoredApiKey(secrets: Pick<SecretStore, "get">): Promise<string> {
  return normalizeApiKey(await secrets.get(apiKeySecretKey));
}
