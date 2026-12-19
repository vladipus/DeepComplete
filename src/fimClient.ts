import { fetchWithProxy, ProxySettings } from "./httpProxy";

export interface FimCompletionOptions {
  apiKey: string;
  baseUrl: string;
  model: string;
  prefix: string;
  suffix: string;
  maxTokens: number;
  temperature: number;
  timeoutMs: number;
  stopSequences: string[];
  proxy?: ProxySettings;
}

export interface FimRequestBody {
  model: string;
  prompt: string;
  suffix?: string;
  max_tokens: number;
  temperature: number;
  stop?: string[];
  stream: false;
}

export interface FimUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cacheHitTokens: number;
  cacheMissTokens: number;
}

export interface FimCompletionResult {
  text: string;
  usage?: FimUsage;
}

export interface FimRequestErrorDetails {
  status?: number;
  retryAfterMs?: number;
  cause?: unknown;
}

export class FimRequestError extends Error {
  public readonly status?: number;
  public readonly retryAfterMs?: number;

  public constructor(message: string, details: FimRequestErrorDetails = {}) {
    super(message, details.cause === undefined ? undefined : { cause: details.cause });
    this.name = "FimRequestError";
    this.status = details.status;
    this.retryAfterMs = details.retryAfterMs;
  }
}

export type FetchImplementation = (input: string, init: RequestInit) => Promise<Response>;

const MAX_RAW_ERROR_CHARS = 8192;
const MAX_ERROR_DETAIL_CHARS = 2000;

export function buildCompletionsUrl(baseUrl: string): string {
  let url: URL;

  try {
    url = new URL(baseUrl.trim());
  } catch {
    throw new Error("DeepComplete baseUrl must be a valid absolute URL.");
  }

  if (url.username || url.password) {
    throw new Error("DeepComplete baseUrl must not contain credentials.");
  }

  if (url.search || url.hash) {
    throw new Error("DeepComplete baseUrl must not contain a query string or fragment.");
  }

  const isSecure = url.protocol === "https:";
  const isLocalHttp = url.protocol === "http:" && isLoopbackHostname(url.hostname);
  if (!isSecure && !isLocalHttp) {
    throw new Error("DeepComplete baseUrl must use HTTPS (HTTP is allowed only for localhost).");
  }

  const pathname = url.pathname.replace(/\/+$/, "");
  if (pathname.endsWith("/completions")) {
    throw new Error("DeepComplete baseUrl must not include the /completions endpoint.");
  }

  url.pathname = `${pathname}/completions`;
  url.search = "";
  url.hash = "";
  return url.toString();
}

export function buildFimRequestBody(options: FimCompletionOptions): FimRequestBody {
  const body: FimRequestBody = {
    model: options.model,
    prompt: options.prefix,
    max_tokens: options.maxTokens,
    temperature: options.temperature,
    stream: false,
  };

  if (options.suffix.length > 0) {
    body.suffix = options.suffix;
  }

  if (options.stopSequences.length > 0) {
    body.stop = options.stopSequences;
  }

  return body;
}

export async function requestFimCompletion(
  options: FimCompletionOptions,
  abortSignal?: AbortSignal,
  fetchImplementation: FetchImplementation = (input, init) => fetchWithProxy(input, init, options.proxy),
): Promise<FimCompletionResult> {
  const timeoutController = new AbortController();
  let didTimeout = false;
  const timeout = setTimeout(() => {
    didTimeout = true;
    timeoutController.abort();
  }, options.timeoutMs);
  const abortRequest = () => timeoutController.abort();

  if (abortSignal?.aborted) {
    timeoutController.abort();
  } else {
    abortSignal?.addEventListener("abort", abortRequest);
  }

  try {
    const response = await fetchImplementation(buildCompletionsUrl(options.baseUrl), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${options.apiKey}`,
      },
      body: JSON.stringify(buildFimRequestBody(options)),
      signal: timeoutController.signal,
    });

    if (!response.ok) {
      throw new FimRequestError(await createErrorMessage(response), {
        status: response.status,
        retryAfterMs: parseRetryAfterMilliseconds(response.headers.get("retry-after")),
      });
    }

    return extractCompletionResult(await response.json());
  } catch (error) {
    if (didTimeout) {
      throw new FimRequestError(`DeepComplete request timed out after ${options.timeoutMs} ms.`, {
        cause: error,
      });
    }

    throw error;
  } finally {
    clearTimeout(timeout);
    abortSignal?.removeEventListener("abort", abortRequest);
  }
}

export function extractCompletionResult(responseBody: unknown): FimCompletionResult {
  if (!isRecord(responseBody) || !Array.isArray(responseBody.choices) || responseBody.choices.length === 0) {
    throw new Error("DeepComplete response did not include any completion choices.");
  }

  const [firstChoice] = responseBody.choices;
  if (!isRecord(firstChoice) || typeof firstChoice.text !== "string") {
    throw new Error("DeepComplete response choice did not include text.");
  }

  const usage = extractUsage(responseBody);
  return usage ? { text: firstChoice.text, usage } : { text: firstChoice.text };
}

export function extractCompletionText(responseBody: unknown): string {
  return extractCompletionResult(responseBody).text;
}

export function parseRetryAfterMilliseconds(value: string | null, now: number = Date.now()): number | undefined {
  if (value === null) {
    return undefined;
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return undefined;
  }

  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed) * 1000;
  }

  const timestamp = Date.parse(trimmed);
  if (Number.isNaN(timestamp)) {
    return undefined;
  }

  return Math.max(0, timestamp - now);
}

function extractUsage(responseBody: Record<string, unknown>): FimUsage | undefined {
  const rawUsage = responseBody.usage;
  if (!isRecord(rawUsage)) {
    return undefined;
  }

  const promptTokens = readNonNegativeInteger(rawUsage.prompt_tokens);
  const completionTokens = readNonNegativeInteger(rawUsage.completion_tokens);
  const totalTokens = readNonNegativeInteger(rawUsage.total_tokens);
  const promptTokensDetails = isRecord(rawUsage.prompt_tokens_details) ? rawUsage.prompt_tokens_details : undefined;
  const cacheHitTokens =
    readNonNegativeInteger(rawUsage.prompt_cache_hit_tokens) ??
    readNonNegativeInteger(promptTokensDetails?.cached_tokens);
  const cacheMissTokens = readNonNegativeInteger(rawUsage.prompt_cache_miss_tokens);

  if (
    promptTokens === undefined &&
    completionTokens === undefined &&
    totalTokens === undefined &&
    cacheHitTokens === undefined &&
    cacheMissTokens === undefined
  ) {
    return undefined;
  }

  const normalizedPromptTokens = promptTokens ?? 0;
  const normalizedCacheHitTokens = cacheHitTokens ?? 0;

  return {
    promptTokens: normalizedPromptTokens,
    completionTokens: completionTokens ?? 0,
    totalTokens: totalTokens ?? normalizedPromptTokens + (completionTokens ?? 0),
    cacheHitTokens: normalizedCacheHitTokens,
    cacheMissTokens: cacheMissTokens ?? Math.max(0, normalizedPromptTokens - normalizedCacheHitTokens),
  };
}

async function createErrorMessage(response: Response): Promise<string> {
  const { text, truncated } = await readResponseTextLimited(response, MAX_RAW_ERROR_CHARS);
  const statusText = response.statusText ? ` ${response.statusText}` : "";
  const sanitized = sanitizeErrorDetail(text, MAX_ERROR_DETAIL_CHARS);
  const cappedResponseText =
    truncated && !sanitized.endsWith("… [truncated]")
      ? `${sanitized}${sanitized.length > 0 ? " " : ""}… [truncated]`
      : sanitized;
  const detail = cappedResponseText ? `: ${cappedResponseText}` : "";

  return `DeepComplete request failed (${response.status}${statusText})${detail}`;
}

export function sanitizeErrorDetail(value: string, maxChars: number = MAX_ERROR_DETAIL_CHARS): string {
  if (maxChars <= 0) {
    return "";
  }

  const withoutAnsi = stripAnsiSequences(value);
  let normalized = "";
  let previousWasSpace = false;

  for (const character of withoutAnsi) {
    const codePoint = character.codePointAt(0) ?? 0;
    if (codePoint === 9 || codePoint === 10 || codePoint === 13 || codePoint === 32) {
      if (!previousWasSpace) {
        normalized += " ";
        previousWasSpace = true;
      }
      continue;
    }

    if (codePoint < 0x20 || codePoint === 0x7f) {
      continue;
    }

    normalized += character;
    previousWasSpace = false;
  }

  normalized = normalized.trim();
  if (normalized.length <= maxChars) {
    return normalized;
  }

  return `${normalized.slice(0, maxChars)}… [truncated]`;
}

async function readResponseTextLimited(
  response: Response,
  maxChars: number,
): Promise<{ text: string; truncated: boolean }> {
  const body = response.body;
  if (!body) {
    return { text: "", truncated: false };
  }

  const reader = body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let truncated = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (value) {
        text += decoder.decode(value, { stream: true });
      }
      if (text.length > maxChars) {
        truncated = true;
        await reader.cancel();
        break;
      }
    }
    if (!truncated) {
      text += decoder.decode();
    }
  } finally {
    reader.releaseLock();
  }

  return { text, truncated };
}

function stripAnsiSequences(value: string): string {
  let result = "";

  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code !== 0x1b) {
      result += value[index];
      continue;
    }

    const nextCode = value.charCodeAt(index + 1);
    if (nextCode === 0x5b) {
      let cursor = index + 2;
      while (cursor < value.length) {
        const finalCode = value.charCodeAt(cursor);
        if (finalCode >= 0x40 && finalCode <= 0x7e) {
          cursor += 1;
          break;
        }
        cursor += 1;
      }
      index = cursor - 1;
    } else if (Number.isFinite(nextCode)) {
      index += 1;
    }
  }

  return result;
}

function readNonNegativeInteger(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return undefined;
  }

  return Math.round(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized === "[::1]"
  );
}
