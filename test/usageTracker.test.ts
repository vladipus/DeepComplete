import assert from "node:assert/strict";
import test from "node:test";
import { FimUsage } from "../src/fimClient";
import { usageStateKey, UsagePersistence, UsageTracker } from "../src/usageTracker";

class MemoryPersistence implements UsagePersistence {
  public readonly values = new Map<string, unknown>();
  public readonly updatedKeys: string[] = [];

  public get<T>(key: string): T | undefined {
    return this.values.get(key) as T | undefined;
  }

  public async update(key: string, value: unknown): Promise<void> {
    this.updatedKeys.push(key);
    this.values.set(key, value);
  }
}

const usage: FimUsage = {
  promptTokens: 1000,
  completionTokens: 100,
  totalTokens: 1100,
  cacheHitTokens: 800,
  cacheMissTokens: 200,
};

test("UsageTracker records, persists, and restores per-model usage", async () => {
  const persistence = new MemoryPersistence();
  const tracker = new UsageTracker(persistence, () => new Date("2026-12-20T02:00:00Z"));

  await tracker.record("deepseek-flash", usage);

  assert.equal(tracker.getState().models["deepseek-flash"].requests, 1);
  assert.deepEqual(persistence.updatedKeys, [usageStateKey]);

  const restored = new UsageTracker(persistence);
  assert.equal(restored.getState().models["deepseek-flash"].requests, 1);
  assert.equal(restored.getState().models["deepseek-flash"].estimatedCostUsd, 0.0000924);
});

test("UsageTracker reset clears memory and persisted state", async () => {
  const persistence = new MemoryPersistence();
  const tracker = new UsageTracker(persistence);
  await tracker.record("deepseek-flash", usage);

  await tracker.reset();

  assert.deepEqual(tracker.getState(), { models: {} });
  assert.deepEqual(new UsageTracker(persistence).getState(), { models: {} });
});

test("UsageTracker ignores corrupt persisted data", () => {
  const persistence = new MemoryPersistence();
  persistence.values.set(usageStateKey, "not-an-object");

  assert.deepEqual(new UsageTracker(persistence).getState(), { models: {} });
});

test("UsageTracker notifies listeners when usage is recorded or reset", async () => {
  const tracker = new UsageTracker(new MemoryPersistence());
  const events: number[] = [];
  const unsubscribe = tracker.onDidChange(() => events.push(tracker.getState().models["deepseek-flash"]?.requests ?? 0));

  await tracker.record("deepseek-flash", usage);
  await tracker.reset();
  unsubscribe();
  await tracker.record("deepseek-flash", usage);

  assert.deepEqual(events, [1, 0]);
});
