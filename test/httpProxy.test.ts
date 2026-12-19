import assert from "node:assert/strict";
import fs from "node:fs";
import * as http from "node:http";
import * as https from "node:https";
import * as net from "node:net";
import path from "node:path";
import test from "node:test";
import { fetchWithProxy, ProxySettings, shouldBypassProxy } from "../src/httpProxy";

function listen(server: net.Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address && typeof address === "object") {
        resolve(address.port);
      } else {
        reject(new Error("server did not bind to a TCP port"));
      }
    });
  });
}

function close(server: net.Server): Promise<void> {
  return new Promise((resolve) => {
    (server as http.Server).closeAllConnections?.();
    server.close(() => resolve());
  });
}

function readRequestBody(request: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

const noProxySettings: ProxySettings = {
  proxyUrl: "http://proxy.corp.test:8080",
  strictSSL: true,
  noProxy: ["internal.test", ".corp.test", "special.test:8443"],
};

test("shouldBypassProxy handles absent proxy, loopback hosts, and noProxy host patterns", () => {
  assert.equal(shouldBypassProxy(new URL("https://api.deepseek.com"), undefined), true);
  assert.equal(shouldBypassProxy(new URL("https://api.deepseek.com"), noProxySettings), false);
  assert.equal(shouldBypassProxy(new URL("http://localhost:8080"), noProxySettings), true);
  assert.equal(shouldBypassProxy(new URL("http://127.0.0.1:8080"), noProxySettings), true);
  assert.equal(shouldBypassProxy(new URL("http://[::1]:8080"), noProxySettings), true);
  assert.equal(shouldBypassProxy(new URL("https://internal.test"), noProxySettings), true);
  assert.equal(shouldBypassProxy(new URL("https://api.corp.test"), noProxySettings), true);
  assert.equal(shouldBypassProxy(new URL("https://special.test:8443"), noProxySettings), true);
  assert.equal(shouldBypassProxy(new URL("https://special.test"), noProxySettings), false);
  assert.equal(
    shouldBypassProxy(new URL("https://anything.test"), { ...noProxySettings, noProxy: ["*"] }),
    true,
  );
});

test("fetchWithProxy sends absolute-form HTTP requests and proxy credentials to the configured proxy", async () => {
  let seen: { url?: string; method?: string; headers: http.IncomingHttpHeaders; body?: string } | undefined;
  const proxyServer = http.createServer(async (request, response) => {
    seen = {
      url: request.url,
      method: request.method,
      headers: request.headers,
      body: await readRequestBody(request),
    };
    response.writeHead(200, { "content-type": "application/json", "x-proxied": "yes" });
    response.end(JSON.stringify({ ok: true }));
  });
  const proxyPort = await listen(proxyServer);

  try {
    const response = await fetchWithProxy(
      "http://example.test/v1/resource?x=1",
      {
        method: "POST",
        headers: { Authorization: "Bearer target-key", "Content-Type": "application/json" },
        body: '{"a":1}',
      },
      {
        proxyUrl: `http://proxyuser:proxypass@127.0.0.1:${proxyPort}`,
        strictSSL: true,
        noProxy: [],
      },
    );

    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-proxied"), "yes");
    assert.deepEqual(await response.json(), { ok: true });
    assert.equal(seen?.url, "http://example.test/v1/resource?x=1");
    assert.equal(seen?.method, "POST");
    assert.equal(seen?.headers.host, "example.test");
    assert.equal(seen?.headers.authorization, "Bearer target-key");
    assert.equal(
      seen?.headers["proxy-authorization"],
      `Basic ${Buffer.from("proxyuser:proxypass").toString("base64")}`,
    );
    assert.equal(seen?.body, '{"a":1}');
  } finally {
    await close(proxyServer);
  }
});

test("fetchWithProxy tunnels HTTPS through CONNECT and keeps target credentials inside TLS", async () => {
  const fixturesPath = path.resolve(__dirname, "../../test/fixtures");
  const key = fs.readFileSync(path.join(fixturesPath, "proxy-test-key.pem"));
  const cert = fs.readFileSync(path.join(fixturesPath, "proxy-test-cert.pem"));
  let targetSeen: { url?: string; authorization?: string; body?: string } | undefined;
  const targetServer = https.createServer({ key, cert }, async (request, response) => {
    targetSeen = {
      url: request.url,
      authorization: request.headers.authorization,
      body: await readRequestBody(request),
    };
    response.writeHead(201, { "content-type": "application/json" });
    response.end(JSON.stringify({ ok: true, url: request.url }));
  });
  const targetPort = await listen(targetServer);

  let connectSeen: { url?: string; authorization?: string } | undefined;
  const proxyServer = http.createServer();
  proxyServer.on("connect", (request, clientSocket, head) => {
    connectSeen = { url: request.url, authorization: request.headers["proxy-authorization"] };
    const upstreamSocket = net.connect(targetPort, "127.0.0.1", () => {
      clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length > 0) {
        upstreamSocket.write(head);
      }
      upstreamSocket.pipe(clientSocket);
      clientSocket.pipe(upstreamSocket);
    });
    upstreamSocket.on("error", () => {
      clientSocket.end("HTTP/1.1 502 Bad Gateway\r\n\r\n");
    });
    upstreamSocket.on("close", () => clientSocket.destroy());
    clientSocket.on("close", () => upstreamSocket.destroy());
  });
  const proxyPort = await listen(proxyServer);

  try {
    const response = await fetchWithProxy(
      `https://target.test:${targetPort}/completions`,
      {
        method: "POST",
        headers: { Authorization: "Bearer target-key", "Content-Type": "application/json" },
        body: '{"hello":"world"}',
      },
      {
        proxyUrl: `http://proxyuser:proxypass@127.0.0.1:${proxyPort}`,
        strictSSL: false,
        noProxy: [],
      },
    );

    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), { ok: true, url: "/completions" });
    assert.equal(connectSeen?.url, `target.test:${targetPort}`);
    assert.equal(
      connectSeen?.authorization,
      `Basic ${Buffer.from("proxyuser:proxypass").toString("base64")}`,
    );
    assert.equal(targetSeen?.url, "/completions");
    assert.equal(targetSeen?.authorization, "Bearer target-key");
    assert.equal(targetSeen?.body, '{"hello":"world"}');
  } finally {
    await close(proxyServer);
    await close(targetServer);
  }
});

test("fetchWithProxy reports proxy CONNECT failures", async () => {
  const proxyServer = http.createServer();
  proxyServer.on("connect", (_request, clientSocket) => {
    clientSocket.end("HTTP/1.1 407 Proxy Authentication Required\r\nContent-Length: 0\r\n\r\n");
  });
  const proxyPort = await listen(proxyServer);

  try {
    await assert.rejects(
      () =>
        fetchWithProxy(
          "https://api.deepseek.com/beta/completions",
          { method: "POST", body: "{}" },
          { proxyUrl: `http://127.0.0.1:${proxyPort}`, strictSSL: true, noProxy: [] },
        ),
      /proxy CONNECT failed \(407/,
    );
  } finally {
    await close(proxyServer);
  }
});

test("fetchWithProxy rejects unsupported proxy URL schemes", async () => {
  await assert.rejects(
    () =>
      fetchWithProxy(
        "https://api.deepseek.com/beta/completions",
        {},
        { proxyUrl: "socks5://127.0.0.1:1080", strictSSL: true, noProxy: [] },
      ),
    /supports HTTP and HTTPS proxies/,
  );
});
