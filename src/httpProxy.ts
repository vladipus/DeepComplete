import * as http from "node:http";
import * as https from "node:https";
import { isIP } from "node:net";
import { Duplex, Readable } from "node:stream";
import * as tls from "node:tls";

export interface ProxySettings {
  proxyUrl?: string;
  strictSSL: boolean;
  authorization?: string;
  noProxy: string[];
}

export async function fetchWithProxy(
  input: string,
  init: RequestInit = {},
  proxySettings?: ProxySettings,
): Promise<Response> {
  const target = new URL(input);
  if (shouldBypassProxy(target, proxySettings) || !proxySettings?.proxyUrl) {
    return fetch(input, init);
  }

  const proxyUrl = parseProxyUrl(proxySettings.proxyUrl);
  const proxyPort = Number(proxyUrl.port || (proxyUrl.protocol === "https:" ? 443 : 80));
  const method = (init.method ?? "GET").toUpperCase();
  const headers = normalizeRequestHeaders(init.headers);
  const body = toRequestBody(init.body);
  const proxyAuthorization = resolveProxyAuthorization(proxyUrl, proxySettings.authorization);

  if (target.protocol === "https:") {
    return requestHttpsViaProxy(
      target,
      proxyUrl,
      proxyPort,
      proxySettings,
      init,
      method,
      headers,
      body,
      proxyAuthorization,
    );
  }

  if (target.protocol === "http:") {
    return requestHttpViaProxy(
      target,
      proxyUrl,
      proxyPort,
      proxySettings,
      init,
      method,
      headers,
      body,
      proxyAuthorization,
    );
  }

  throw new Error(`DeepComplete cannot proxy the ${target.protocol} protocol.`);
}

export function shouldBypassProxy(target: URL, proxySettings: ProxySettings | undefined): boolean {
  if (!proxySettings?.proxyUrl) {
    return true;
  }

  if (isLoopbackHostname(target.hostname)) {
    return true;
  }

  const port = target.port || (target.protocol === "https:" ? "443" : "80");
  return proxySettings.noProxy.some((entry) => matchesNoProxyEntry(entry, target.hostname, port));
}

function parseProxyUrl(proxyUrl: string): URL {
  let url: URL;
  try {
    url = new URL(proxyUrl.trim());
  } catch {
    throw new Error("DeepComplete http.proxy must be a valid URL.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(
      `DeepComplete supports HTTP and HTTPS proxies in http.proxy (received ${url.protocol.replace(":", "")}).`,
    );
  }

  if (!url.hostname) {
    throw new Error("DeepComplete http.proxy must include a hostname.");
  }

  return url;
}

function requestHttpsViaProxy(
  target: URL,
  proxyUrl: URL,
  proxyPort: number,
  proxySettings: ProxySettings,
  init: RequestInit,
  method: string,
  headers: Record<string, string>,
  body: Buffer | undefined,
  proxyAuthorization: string | undefined,
): Promise<Response> {
  const targetPort = Number(target.port || 443);
  const authority = `${target.hostname}:${targetPort}`;
  const connectHeaders: Record<string, string> = { host: authority };
  if (proxyAuthorization) {
    connectHeaders["proxy-authorization"] = proxyAuthorization;
  }

  return new Promise<Response>((resolve, reject) => {
    const onConnect = (response: http.IncomingMessage, socket: Duplex, head: Buffer): void => {
      if (response.statusCode !== 200) {
        socket.destroy();
        const status = response.statusCode ?? "unknown";
        const statusText = response.statusMessage ? ` ${response.statusMessage}` : "";
        reject(new Error(`DeepComplete proxy CONNECT failed (${status}${statusText}).`));
        return;
      }

      if (head.length > 0) {
        socket.unshift(head);
      }

      const tlsSocket = tls.connect({
        socket,
        servername: isIP(stripBrackets(target.hostname)) === 0 ? target.hostname : undefined,
        rejectUnauthorized: proxySettings.strictSSL,
      });

      const agent = new http.Agent({ keepAlive: false });
      agent.createConnection = () => tlsSocket;

      const targetHeaders: Record<string, string> = {
        ...headers,
        host: target.host,
        connection: "close",
      };
      if (body) {
        targetHeaders["content-length"] = String(body.byteLength);
      }

      const targetRequest = http.request(
        {
          hostname: target.hostname,
          port: targetPort,
          method,
          path: `${target.pathname}${target.search}`,
          headers: targetHeaders,
          agent,
          signal: init.signal ?? undefined,
        },
        (incoming) => {
          resolve(toResponse(incoming, method));
        },
      );
      targetRequest.once("error", (error) => {
        tlsSocket.destroy();
        reject(error);
      });
      if (body) {
        targetRequest.end(body);
      } else {
        targetRequest.end();
      }
    };

    const connectOptions: http.RequestOptions = {
      hostname: proxyUrl.hostname,
      port: proxyPort,
      method: "CONNECT",
      path: authority,
      headers: connectHeaders,
      agent: false,
      signal: init.signal ?? undefined,
    };
    const connectRequest =
      proxyUrl.protocol === "https:"
        ? https.request({ ...connectOptions, rejectUnauthorized: proxySettings.strictSSL })
        : http.request(connectOptions);
    connectRequest.once("connect", onConnect as (...args: unknown[]) => void);

    connectRequest.once("error", (error) => {
      reject(new Error(`DeepComplete could not reach the HTTP proxy: ${error.message}`, { cause: error }));
    });
    connectRequest.end();
  });
}

function requestHttpViaProxy(
  target: URL,
  proxyUrl: URL,
  proxyPort: number,
  proxySettings: ProxySettings,
  init: RequestInit,
  method: string,
  headers: Record<string, string>,
  body: Buffer | undefined,
  proxyAuthorization: string | undefined,
): Promise<Response> {
  const proxyHeaders: Record<string, string> = {
    ...headers,
    host: target.host,
  };
  if (proxyAuthorization) {
    proxyHeaders["proxy-authorization"] = proxyAuthorization;
  }
  if (body) {
    proxyHeaders["content-length"] = String(body.byteLength);
  }

  const requestOptions: http.RequestOptions = {
    hostname: proxyUrl.hostname,
    port: proxyPort,
    method,
    path: `${target.protocol}//${target.host}${target.pathname}${target.search}`,
    headers: proxyHeaders,
    agent: false,
    signal: init.signal ?? undefined,
  };

  return new Promise<Response>((resolve, reject) => {
    const onResponse = (incoming: http.IncomingMessage): void => {
      resolve(toResponse(incoming, method));
    };
    const proxyRequest =
      proxyUrl.protocol === "https:"
        ? https.request({ ...requestOptions, rejectUnauthorized: proxySettings.strictSSL }, onResponse)
        : http.request(requestOptions, onResponse);

    proxyRequest.once("error", (error) => {
      reject(new Error(`DeepComplete could not reach the HTTP proxy: ${error.message}`, { cause: error }));
    });
    if (body) {
      proxyRequest.end(body);
    } else {
      proxyRequest.end();
    }
  });
}

function toResponse(incoming: http.IncomingMessage, method: string): Response {
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        headers.append(name, item);
      }
    } else if (value !== undefined) {
      headers.set(name, value);
    }
  }

  const status = incoming.statusCode ?? 502;
  const noBody = method === "HEAD" || status === 204 || status === 205 || status === 304;
  const body = noBody ? null : (Readable.toWeb(incoming) as unknown as ReadableStream<Uint8Array>);

  return new Response(body, {
    status,
    statusText: incoming.statusMessage ?? "",
    headers,
  });
}

function normalizeRequestHeaders(headers: HeadersInit | undefined): Record<string, string> {
  const normalized: Record<string, string> = {};
  if (!headers) {
    return normalized;
  }

  new Headers(headers).forEach((value, key) => {
    normalized[key.toLowerCase()] = value;
  });
  return normalized;
}

function toRequestBody(body: RequestInit["body"]): Buffer | undefined {
  if (body === null || body === undefined) {
    return undefined;
  }

  if (typeof body === "string") {
    return Buffer.from(body);
  }

  if (Buffer.isBuffer(body)) {
    return body;
  }

  if (body instanceof Uint8Array) {
    return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  }

  if (body instanceof ArrayBuffer) {
    return Buffer.from(body);
  }

  throw new Error("DeepComplete proxy transport does not support this request body type.");
}

function resolveProxyAuthorization(proxyUrl: URL, explicitAuthorization: string | undefined): string | undefined {
  if (explicitAuthorization?.trim()) {
    return explicitAuthorization.trim();
  }

  if (proxyUrl.username || proxyUrl.password) {
    const username = decodeUserInfo(proxyUrl.username);
    const password = decodeUserInfo(proxyUrl.password);
    return `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
  }

  return undefined;
}

function decodeUserInfo(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function matchesNoProxyEntry(entry: string, hostname: string, port: string): boolean {
  let candidate = entry.trim().toLowerCase();
  if (candidate.length === 0) {
    return false;
  }
  if (candidate === "*") {
    return true;
  }

  if (candidate.includes("://")) {
    try {
      candidate = new URL(candidate).hostname.toLowerCase();
    } catch {
      return false;
    }
  }

  let entryHost = candidate;
  let entryPort: string | undefined;

  if (entryHost.startsWith("[")) {
    const closingBracket = entryHost.indexOf("]");
    if (closingBracket >= 0) {
      const bracketHost = entryHost.slice(0, closingBracket + 1);
      const remainder = entryHost.slice(closingBracket + 1);
      if (remainder.startsWith(":")) {
        entryPort = remainder.slice(1);
      }
      entryHost = bracketHost;
    }
  } else {
    const firstColon = entryHost.indexOf(":");
    const lastColon = entryHost.lastIndexOf(":");
    if (firstColon > 0 && firstColon === lastColon && /^\d+$/.test(entryHost.slice(lastColon + 1))) {
      entryPort = entryHost.slice(lastColon + 1);
      entryHost = entryHost.slice(0, lastColon);
    }
  }

  if (entryPort !== undefined && entryPort !== port) {
    return false;
  }

  const host = stripBrackets(hostname.toLowerCase());
  const normalizedEntryHost = stripBrackets(entryHost);

  if (normalizedEntryHost.startsWith(".")) {
    const suffix = normalizedEntryHost;
    return host === suffix.slice(1) || host.endsWith(suffix);
  }

  return host === normalizedEntryHost || host.endsWith(`.${normalizedEntryHost}`);
}

function stripBrackets(hostname: string): string {
  return hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
}

function isLoopbackHostname(hostname: string): boolean {
  const normalized = stripBrackets(hostname.toLowerCase());
  return normalized === "localhost" || normalized === "127.0.0.1" || normalized === "::1";
}
