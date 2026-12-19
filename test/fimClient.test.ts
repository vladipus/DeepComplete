import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCompletionsUrl,
  buildFimRequestBody,
  extractCompletionResult,
  extractCompletionText,
  FetchImplementation,
  FimCompletionOptions,
  FimRequestError,
  parseRetryAfterMilliseconds,
  requestFimCompletion,
  sanitizeErrorDetail,
} from "../src/fimClient";

const baseOptions: FimCompletionOptions = {
  apiKey: "sk-test",
  baseUrl: "https://api.deepseek.com/beta/",
  model: "deepseek-flash",
  prefix: "function fib(n) {\n  ",
  suffix: "\n}",
  maxTokens: 128,
  temperature: 0.2,
  timeoutMs: 15000,
  stopSequences: ["\n\n"],
};

test("buildCompletionsUrl appends completions to a trimmed base URL", () => {
  assert.equal(buildCompletionsUrl("https://api.deepseek.com/beta/"), "https://api.deepseek.com/beta/completions");
});

test("buildCompletionsUrl accepts HTTP only for loopback endpoints", () => {
  assert.equal(buildCompletionsUrl("http://localhost:8080/v1"), "http://localhost:8080/v1/completions");
  assert.equal(buildCompletionsUrl("http://127.0.0.1:11434"), "http://127.0.0.1:11434/completions");
  assert.equal(buildCompletionsUrl("http://[::1]:8080/v1/"), "http://[::1]:8080/v1/completions");
});

test("buildCompletionsUrl rejects unsafe or malformed base URLs", () => {
  assert.throws(() => buildCompletionsUrl(""), /valid absolute URL/);
  assert.throws(() => buildCompletionsUrl("not-a-url"), /valid absolute URL/);
  assert.throws(() => buildCompletionsUrl("http://example.test/beta"), /must use HTTPS/);
  assert.throws(() => buildCompletionsUrl("ftp://example.test/beta"), /must use HTTPS/);
  assert.throws(() => buildCompletionsUrl("https://user:pass@example.test/beta"), /must not contain credentials/);
  assert.throws(() => buildCompletionsUrl("https://example.test/beta?x=1"), /query string or fragment/);
  assert.throws(() => buildCompletionsUrl("https://example.test/beta#fragment"), /query string or fragment/);
  assert.throws(
    () => buildCompletionsUrl("https://api.deepseek.com/beta/completions"),
    /must not include the \/completions endpoint/,
  );
});

test("buildFimRequestBody maps extension options to DeepSeek fields", () => {
  assert.deepEqual(buildFimRequestBody(baseOptions), {
    model: "deepseek-flash",
    prompt: "function fib(n) {\n  ",
    suffix: "\n}",
    max_tokens: 128,
    temperature: 0.2,
    stop: ["\n\n"],
    stream: false,
  });
});

test("buildFimRequestBody omits empty optional fields", () => {
  const body = buildFimRequestBody({ ...baseOptions, suffix: "", stopSequences: [] });

  assert.equal("suffix" in body, false);
  assert.equal("stop" in body, false);
});

test("extractCompletionText returns the first choice text", () => {
  const text = extractCompletionText({ choices: [{ text: "return n;" }] });

  assert.equal(text, "return n;");
});

test("extractCompletionText rejects malformed response bodies", () => {
  assert.throws(() => extractCompletionText({ choices: [] }), /did not include any completion choices/);
  assert.throws(() => extractCompletionText({ choices: [{ value: "missing text" }] }), /did not include text/);
});

test("extractCompletionResult parses DeepSeek usage and derives missing cache-miss tokens", () => {
  const result = extractCompletionResult({
    choices: [{ text: "return n;" }],
    usage: {
      prompt_tokens: 100,
      completion_tokens: 5,
      prompt_cache_hit_tokens: 60,
    },
  });

  assert.deepEqual(result, {
    text: "return n;",
    usage: {
      promptTokens: 100,
      completionTokens: 5,
      totalTokens: 105,
      cacheHitTokens: 60,
      cacheMissTokens: 40,
    },
  });
});

test("extractCompletionResult leaves usage undefined when the response omits it", () => {
  assert.deepEqual(extractCompletionResult({ choices: [{ text: "ok" }] }), { text: "ok" });
});

test("requestFimCompletion posts a non-streaming FIM request", async () => {
  const calls: Array<{ input: string; init: RequestInit }> = [];
  const fetchImplementation: FetchImplementation = async (input, init) => {
    calls.push({ input, init });
    return new Response(
      JSON.stringify({
        choices: [{ text: "return fib(n - 1) + fib(n - 2);" }],
        usage: {
          prompt_tokens: 120,
          completion_tokens: 12,
          total_tokens: 132,
          prompt_cache_hit_tokens: 80,
          prompt_cache_miss_tokens: 40,
        },
      }),
      {
      status: 200,
      headers: { "Content-Type": "application/json" },
      },
    );
  };

  const completion = await requestFimCompletion(baseOptions, undefined, fetchImplementation);

  assert.deepEqual(completion, {
    text: "return fib(n - 1) + fib(n - 2);",
    usage: {
      promptTokens: 120,
      completionTokens: 12,
      totalTokens: 132,
      cacheHitTokens: 80,
      cacheMissTokens: 40,
    },
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].input, "https://api.deepseek.com/beta/completions");
  assert.deepEqual(JSON.parse(calls[0].init.body as string), buildFimRequestBody(baseOptions));
  assert.deepEqual(calls[0].init.headers, {
    "Content-Type": "application/json",
    Authorization: "Bearer sk-test",
  });
});

test("requestFimCompletion reports HTTP errors", async () => {
  const fetchImplementation: FetchImplementation = async () => new Response("invalid key", {
    status: 401,
    statusText: "Unauthorized",
  });

  await assert.rejects(() => requestFimCompletion(baseOptions, undefined, fetchImplementation), /401 Unauthorized\): invalid key/);
});

test("requestFimCompletion preserves HTTP status and Retry-After on errors", async () => {
  const fetchImplementation: FetchImplementation = async () =>
    new Response("slow down", {
      status: 429,
      statusText: "Too Many Requests",
      headers: { "Retry-After": "3" },
    });

  await assert.rejects(
    () => requestFimCompletion(baseOptions, undefined, fetchImplementation),
    (error: unknown) => {
      assert.ok(error instanceof FimRequestError);
      assert.equal(error.status, 429);
      assert.equal(error.retryAfterMs, 3000);
      return true;
    },
  );
});

test("parseRetryAfterMilliseconds handles delay seconds and HTTP dates", () => {
  const now = Date.UTC(2026, 11, 20, 0, 0, 0);

  assert.equal(parseRetryAfterMilliseconds("12", now), 12000);
  assert.equal(parseRetryAfterMilliseconds("Sun, 20 Dec 2026 00:00:05 GMT", now), 5000);
  assert.equal(parseRetryAfterMilliseconds("not-a-date", now), undefined);
  assert.equal(parseRetryAfterMilliseconds(null, now), undefined);
});

test("sanitizeErrorDetail strips ANSI escapes and control characters and normalizes whitespace", () => {
  const dirty = "\u001b[31mred\u001b[0m\u0000\u0007\r\nnext\tline  ";

  assert.equal(sanitizeErrorDetail(dirty), "red next line");
  assert.equal(sanitizeErrorDetail("a".repeat(2500)).length, 2013);
  assert.match(sanitizeErrorDetail("a".repeat(2500)), /… \[truncated\]$/);
});

test("requestFimCompletion sanitizes and caps raw error bodies before exposing them", async () => {
  const rawBody = `\u001b[31m${"x".repeat(30_000)}\u0000\u0007\u001b[0m`;
  const fetchImplementation: FetchImplementation = async () => new Response(rawBody, { status: 400 });
  let caught: unknown;

  try {
    await requestFimCompletion(baseOptions, undefined, fetchImplementation);
  } catch (error) {
    caught = error;
  }

  assert.ok(caught instanceof Error);
  assert.match(caught.message, /^DeepComplete request failed \(400\): x+… \[truncated\]$/);
  assert.equal(caught.message.includes("\u001b"), false);
  assert.equal(caught.message.includes("\u0000"), false);
  assert.ok(caught.message.length < 2100);
});

test("requestFimCompletion passes through an already-aborted signal", async () => {
  const abortController = new AbortController();
  abortController.abort();

  const fetchImplementation: FetchImplementation = async (_input, init) => {
    assert.equal(init.signal instanceof AbortSignal, true);
    assert.equal(init.signal?.aborted, true);
    return new Response(JSON.stringify({ choices: [{ text: "" }] }), { status: 200 });
  };

  await requestFimCompletion(baseOptions, abortController.signal, fetchImplementation);
});

test("requestFimCompletion aborts a stalled request and reports a timeout", async () => {
  let fetchWasAborted = false;
  const stalledFetch: FetchImplementation = (_input, init) =>
    new Promise<Response>((_resolve, reject) => {
      const signal = init.signal;
      if (!signal) {
        reject(new Error("missing abort signal"));
        return;
      }

      signal.addEventListener(
        "abort",
        () => {
          fetchWasAborted = true;
          reject(new Error("fetch aborted"));
        },
        { once: true },
      );
    });

  await assert.rejects(
    () => requestFimCompletion({ ...baseOptions, timeoutMs: 20 }, undefined, stalledFetch),
    /timed out after 20 ms/,
  );
  assert.equal(fetchWasAborted, true);
});

test("requestFimCompletion does not label caller cancellation as a timeout", async () => {
  const abortController = new AbortController();
  const stalledFetch: FetchImplementation = (_input, init) =>
    new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new Error("caller aborted")), { once: true });
    });

  const request = requestFimCompletion({ ...baseOptions, timeoutMs: 500 }, abortController.signal, stalledFetch);
  abortController.abort();

  await assert.rejects(() => request, /caller aborted/);
});
