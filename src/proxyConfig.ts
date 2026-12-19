import { ProxySettings } from "./httpProxy";

export interface HttpConfigurationReader {
  get<T>(key: string, defaultValue: T): T | undefined;
}

export function readProxySettings(configuration: HttpConfigurationReader): ProxySettings {
  const proxy = readNonEmptyString(configuration.get("proxy", ""));
  const rawStrictSSL: unknown = configuration.get("proxyStrictSSL", true);
  const strictSSL = rawStrictSSL !== false;
  const authorization = readNonEmptyString(configuration.get("proxyAuthorization", ""));
  const rawNoProxy: unknown = configuration.get("noProxy", []);
  const noProxy = Array.isArray(rawNoProxy)
    ? rawNoProxy
        .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        .map((item) => item.trim())
    : [];

  return {
    proxyUrl: proxy === "" ? undefined : proxy,
    strictSSL,
    authorization: authorization === "" ? undefined : authorization,
    noProxy,
  };
}

function readNonEmptyString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}
