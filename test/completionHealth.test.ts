import assert from "node:assert/strict";
import test from "node:test";
import { CompletionHealth, describeCompletionFailure } from "../src/completionHealth";
import { FimRequestError } from "../src/fimClient";

test("authentication failures pause automatic requests until the key or settings reset health", () => {
  let now = 1000;
  const health = new CompletionHealth(() => now);

  const failure = health.recordFailure(new FimRequestError("invalid key", { status: 401 }));
  now += 60 * 60 * 1000;

  assert.equal(failure.kind, "auth");
  assert.equal(failure.status, 401);
  assert.equal(health.shouldSkipAutomatic(), true);

  health.recordSuccess();

  assert.equal(health.currentFailure, undefined);
  assert.equal(health.shouldSkipAutomatic(), false);
});

test("rate limits respect Retry-After and then allow automatic retries again", () => {
  let now = 10_000;
  const health = new CompletionHealth(() => now);

  const failure = health.recordFailure(new FimRequestError("slow down", { status: 429, retryAfterMs: 5000 }));

  assert.equal(failure.kind, "rate-limit");
  assert.equal(failure.retryAt, 15_000);
  assert.equal(health.shouldSkipAutomatic(), true);
  now = 14_999;
  assert.equal(health.shouldSkipAutomatic(), true);
  now = 15_000;
  assert.equal(health.shouldSkipAutomatic(), false);
});

test("server failures back off exponentially and cap at five minutes", () => {
  const now = 0;
  const health = new CompletionHealth(() => now);

  assert.equal(health.recordFailure(new FimRequestError("first", { status: 500 })).retryAt, 2000);
  assert.equal(health.recordFailure(new FimRequestError("second", { status: 503 })).retryAt, 4000);
  assert.equal(health.recordFailure(new FimRequestError("third", { status: 500 })).retryAt, 8000);

  for (let index = 0; index < 10; index += 1) {
    health.recordFailure(new FimRequestError("repeated", { status: 500 }));
  }
  assert.equal(health.currentFailure?.retryAt, 300_000);
});

test("configuration rejections pause automatic requests and network errors use normal backoff", () => {
  let now = 0;
  const health = new CompletionHealth(() => now);

  const configFailure = health.recordFailure(new FimRequestError("bad model", { status: 400 }));
  now += 24 * 60 * 60 * 1000;

  assert.equal(configFailure.kind, "configuration");
  assert.equal(health.shouldSkipAutomatic(), true);

  health.reset();
  const networkFailure = health.recordFailure(new Error("fetch failed"));

  assert.equal(networkFailure.kind, "network");
  assert.equal(networkFailure.retryAt, now + 2000);
  assert.equal(health.shouldSkipAutomatic(), true);
});

test("Retry-After values are capped at one hour", () => {
  const health = new CompletionHealth(() => 0);
  const failure = health.recordFailure(new FimRequestError("slow down", { status: 429, retryAfterMs: 24 * 60 * 60 * 1000 }));

  assert.equal(failure.retryAt, 60 * 60 * 1000);
});

test("health listeners receive failure and reset events", () => {
  const health = new CompletionHealth(() => 0);
  const events: Array<string | undefined> = [];
  const unsubscribe = health.onDidChange((failure) => events.push(failure?.kind));

  health.recordFailure(new FimRequestError("invalid key", { status: 401 }));
  health.recordSuccess();
  unsubscribe();
  health.recordFailure(new FimRequestError("server", { status: 500 }));

  assert.deepEqual(events, ["auth", undefined]);
});

test("describeCompletionFailure explains auth blocks and temporary backoff", () => {
  const authFailure = {
    kind: "auth" as const,
    message: "Unauthorized",
    status: 401,
    occurredAt: 0,
  };
  const rateFailure = {
    kind: "rate-limit" as const,
    message: "slow down",
    status: 429,
    occurredAt: 1000,
    retryAt: 6000,
  };

  assert.match(describeCompletionFailure(authFailure, 1000), /API key was rejected \(401\)/);
  assert.match(describeCompletionFailure(authFailure, 1000), /paused until the API key changes/);
  assert.match(describeCompletionFailure(rateFailure, 1000), /Rate limited \(429\)/);
  assert.match(describeCompletionFailure(rateFailure, 1000), /paused until 00:00:06 UTC/);
  assert.match(describeCompletionFailure(rateFailure, 6000), /next typing pause/);
});

test("403 is an auth block and 404 is a configuration block", () => {
  const health = new CompletionHealth(() => 0);

  assert.equal(health.recordFailure(new FimRequestError("forbidden", { status: 403 })).kind, "auth");
  assert.equal(health.shouldSkipAutomatic(), true);

  health.reset();
  assert.equal(health.recordFailure(new FimRequestError("not found", { status: 404 })).kind, "configuration");
  assert.equal(health.shouldSkipAutomatic(), true);
});

test("rate limits without Retry-After use exponential backoff like other transient failures", () => {
  const health = new CompletionHealth(() => 0);

  assert.equal(health.recordFailure(new FimRequestError("limited", { status: 429 })).retryAt, 2000);
  assert.equal(health.recordFailure(new FimRequestError("limited again", { status: 429 })).retryAt, 4000);
});

test("a successful request resets the backoff sequence to its base delay", () => {
  const health = new CompletionHealth(() => 0);

  health.recordFailure(new FimRequestError("first", { status: 500 }));
  health.recordFailure(new FimRequestError("second", { status: 500 }));
  assert.equal(health.currentFailure?.retryAt, 4000);

  health.recordSuccess();
  assert.equal(health.currentFailure, undefined);

  assert.equal(health.recordFailure(new FimRequestError("after success", { status: 500 })).retryAt, 2000);
});

test("Retry-After=0 allows immediate retries and explicit Retry-After overrides exponential delay", () => {
  let now = 5000;
  const health = new CompletionHealth(() => now);

  assert.equal(health.recordFailure(new FimRequestError("limited", { status: 429, retryAfterMs: 0 })).retryAt, 5000);
  assert.equal(health.shouldSkipAutomatic(), false);

  now = 10_000;
  const explicit = health.recordFailure(
    new FimRequestError("server busy", { status: 503, retryAfterMs: 12_000 }),
  );
  assert.equal(explicit.retryAt, 22_000);

  now = 22_000;
  assert.equal(health.shouldSkipAutomatic(), false);
  assert.equal(health.currentFailure?.status, 503);
});

test("failure messages are capped before being stored for tooltips", () => {
  const health = new CompletionHealth(() => 0);
  const failure = health.recordFailure(new Error("x".repeat(1000)));

  assert.equal(failure.message.length, 401);
  assert.equal(failure.message.endsWith("…"), true);
});
