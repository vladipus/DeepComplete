import assert from "node:assert/strict";
import test from "node:test";
import { FimUsage } from "../src/fimClient";
import {
  buildUsageMenuItems,
  createEmptyUsageState,
  estimateUsageCostUsd,
  formatUsageBrief,
  formatUsd,
  isPeakPricing,
  normalizeUsageState,
  recordUsage,
  summarizeUsage,
} from "../src/usageModel";

const sampleUsage: FimUsage = {
  promptTokens: 1000,
  completionTokens: 100,
  totalTokens: 1100,
  cacheHitTokens: 800,
  cacheMissTokens: 200,
};

test("isPeakPricing follows the weekday UTC windows and excludes weekends", () => {
  assert.equal(isPeakPricing(new Date("2026-12-21T02:00:00Z")), true);
  assert.equal(isPeakPricing(new Date("2026-12-21T04:00:00Z")), false);
  assert.equal(isPeakPricing(new Date("2026-12-21T06:00:00Z")), true);
  assert.equal(isPeakPricing(new Date("2026-12-21T10:00:00Z")), false);
  assert.equal(isPeakPricing(new Date("2026-12-20T02:00:00Z")), false);
});

test("estimateUsageCostUsd applies per-model cache-hit, cache-miss, output, and peak rates", () => {
  const offPeak = new Date("2026-12-20T02:00:00Z");
  const peak = new Date("2026-12-21T02:00:00Z");

  assert.equal(estimateUsageCostUsd("deepseek-flash", sampleUsage, offPeak), 0.0000924);
  assert.equal(estimateUsageCostUsd("deepseek-flash", sampleUsage, peak), 0.0001848);
  assert.equal(estimateUsageCostUsd("deepseek-v4-pro", sampleUsage, offPeak), 0.0003476);
  assert.equal(estimateUsageCostUsd("custom-model", sampleUsage, offPeak), undefined);
});

test("recordUsage and summarizeUsage accumulate per-model totals without mutating the source", () => {
  const empty = createEmptyUsageState();
  const at = new Date("2026-12-20T02:00:00Z");
  const first = recordUsage(empty, "deepseek-flash", sampleUsage, at);
  const second = recordUsage(first, "deepseek-flash", sampleUsage, at);
  const third = recordUsage(second, "custom-model", sampleUsage, at);
  const summary = summarizeUsage(third);

  assert.deepEqual(empty, { models: {} });
  assert.equal(second.models["deepseek-flash"].requests, 2);
  assert.equal(second.models["deepseek-flash"].promptTokens, 2000);
  assert.equal(second.models["deepseek-flash"].cacheHitTokens, 1600);
  assert.equal(second.models["deepseek-flash"].estimatedCostUsd, 0.0001848);
  assert.equal(third.models["custom-model"].unpricedRequests, 1);
  assert.equal(summary.requests, 3);
  assert.equal(summary.estimatedCostUsd, 0.0001848);
  assert.equal(summary.unpricedRequests, 1);
});

test("normalizeUsageState ignores corrupt data and keeps valid model totals", () => {
  assert.deepEqual(normalizeUsageState(null), { models: {} });
  assert.deepEqual(normalizeUsageState({ models: { broken: { requests: -1 } } }), { models: {} });
  assert.deepEqual(normalizeUsageState({ models: { zero: { requests: 0 } } }), { models: {} });

  const state = normalizeUsageState({
    models: {
      "deepseek-flash": {
        requests: 2,
        promptTokens: 100,
        completionTokens: 10,
        cacheHitTokens: 60,
        cacheMissTokens: 40,
        estimatedCostUsd: 0.001,
      },
    },
  });

  assert.equal(state.models["deepseek-flash"].requests, 2);
  assert.equal(state.models["deepseek-flash"].unpricedRequests, 0);
});

test("usage formatting stays compact and includes estimated spend", () => {
  assert.equal(formatUsd(0), "$0.0000");
  assert.equal(formatUsd(0.0000924), "$0.0001");
  assert.equal(formatUsd(1.234), "$1.23");
  assert.equal(formatUsageBrief(createEmptyUsageState()), "No requests recorded yet");

  const state = recordUsage(createEmptyUsageState(), "deepseek-flash", sampleUsage, new Date("2026-12-20T02:00:00Z"));
  assert.equal(formatUsageBrief(state), "1 request · ~$0.0001 estimated");
});

test("usage menu shows totals, per-model details, and a reset action only when data exists", () => {
  const emptyItems = buildUsageMenuItems(createEmptyUsageState());
  assert.equal(emptyItems.length, 1);
  assert.equal(emptyItems.some((item) => item.action === "resetUsage"), false);

  const state = recordUsage(
    createEmptyUsageState(),
    "deepseek-flash",
    sampleUsage,
    new Date("2026-12-20T02:00:00Z"),
  );
  const items = buildUsageMenuItems(state);

  assert.equal(items.length, 3);
  assert.equal(items[0].label, "$(dashboard) All requests");
  assert.match(items[0].detail ?? "", /80% cached/);
  assert.equal(items[1].label, "$(hubot) deepseek-flash");
  assert.match(items[1].description ?? "", /1 request · ~\$0\.0001 estimated/);
  assert.equal(items[2].action, "resetUsage");
});
