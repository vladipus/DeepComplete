import assert from "node:assert/strict";
import test from "node:test";
import { HttpConfigurationReader, readProxySettings } from "../src/proxyConfig";

class TestHttpConfiguration implements HttpConfigurationReader {
  public constructor(private readonly values: Record<string, unknown> = {}) {}

  public get<T>(key: string, defaultValue: T): T | undefined {
    return Object.prototype.hasOwnProperty.call(this.values, key) ? (this.values[key] as T) : defaultValue;
  }
}

test("readProxySettings returns secure defaults when VS Code has no HTTP proxy configured", () => {
  assert.deepEqual(readProxySettings(new TestHttpConfiguration()), {
    proxyUrl: undefined,
    strictSSL: true,
    authorization: undefined,
    noProxy: [],
  });
});

test("readProxySettings reads VS Code http.proxy, strict SSL, authorization, and noProxy values", () => {
  assert.deepEqual(
    readProxySettings(
      new TestHttpConfiguration({
        proxy: " http://proxy.corp.test:8080 ",
        proxyStrictSSL: false,
        proxyAuthorization: " Basic dXNlcjpwYXNz ",
        noProxy: ["internal.test", "", 42, ".corp.test"],
      }),
    ),
    {
      proxyUrl: "http://proxy.corp.test:8080",
      strictSSL: false,
      authorization: "Basic dXNlcjpwYXNz",
      noProxy: ["internal.test", ".corp.test"],
    },
  );
});

test("readProxySettings falls back safely on wrong setting types", () => {
  assert.deepEqual(
    readProxySettings(
      new TestHttpConfiguration({
        proxy: 42,
        proxyStrictSSL: "false",
        proxyAuthorization: null,
        noProxy: "internal.test",
      }),
    ),
    {
      proxyUrl: undefined,
      strictSSL: true,
      authorization: undefined,
      noProxy: [],
    },
  );
});
