import assert from "node:assert/strict";
import test from "node:test";
import { CompletionFailure } from "../src/completionHealth";
import { buildStatusBarDisplay, formatModelLabel, StatusBarModelState } from "../src/statusBarModel";
import { createEmptyUsageState, recordUsage } from "../src/usageModel";

const usage = recordUsage(
  createEmptyUsageState(),
  "deepseek-flash",
  {
    promptTokens: 1000,
    completionTokens: 100,
    totalTokens: 1100,
    cacheHitTokens: 800,
    cacheMissTokens: 200,
  },
  new Date("2026-12-20T02:00:00Z"),
);

const readyState: StatusBarModelState = {
  active: false,
  enabled: true,
  hasApiKey: true,
  disableInWorkspace: false,
  triggerMode: "automatic",
  model: "deepseek-flash",
  disabledLanguages: ["markdown", "plaintext", "log"],
  sensitiveFile: false,
  sensitiveOverride: false,
  usage,
};

test("formatModelLabel produces compact names for known models and truncates custom names", () => {
  assert.equal(formatModelLabel("deepseek-flash"), "Flash");
  assert.equal(formatModelLabel("deepseek-v4-pro"), "V4 Pro");
  assert.equal(formatModelLabel("custom-model"), "custom-model");
  assert.equal(formatModelLabel("x".repeat(40)).endsWith("…"), true);
});

test("ready status shows compact model/mode detail and usage in the tooltip", () => {
  const display = buildStatusBarDisplay(readyState);

  assert.equal(display.text, "$(hubot) DeepComplete · Flash · Auto");
  assert.match(display.tooltip, /Usage: 1 request · ~\$0\.0001 estimated\./);
  assert.match(display.tooltip, /Disabled languages: markdown, plaintext, log\./);
});

test("active status keeps the compact state and spinner", () => {
  const display = buildStatusBarDisplay({
    ...readyState,
    active: true,
    sensitiveFile: true,
    model: "deepseek-v4-pro",
    triggerMode: "manual",
  });

  assert.equal(display.text, "$(sync~spin) DeepComplete · V4 Pro · Manual");
  assert.match(display.tooltip, /requesting an autocomplete suggestion/);
});

test("sensitive files show an explicit lock status with an explanatory tooltip", () => {
  const display = buildStatusBarDisplay({
    ...readyState,
    sensitiveFile: true,
    enabled: false,
    hasApiKey: false,
    failure: { kind: "auth", message: "Unauthorized", status: 401, occurredAt: 0 },
  });

  assert.equal(display.text, "$(lock) DeepComplete · SENSITIVE");
  assert.match(display.tooltip, /disabled for this file/);
  assert.match(display.tooltip, /matches the sensitive-file block list or contains binary-looking content/);
  assert.match(display.tooltip, /skipped in both manual and automatic modes/);
  assert.match(display.tooltip, /deepcomplete\.excludedGlobs/);
  assert.match(display.tooltip, /Click to open the menu and review a temporary override/);
  assert.match(display.tooltip, /Usage: 1 request/);
});

test("an active sensitive-file override is explicit and explains when it expires", () => {
  const display = buildStatusBarDisplay({ ...readyState, sensitiveOverride: true });

  assert.equal(display.text, "$(unlock) DeepComplete · SENSITIVE OVERRIDE");
  assert.match(display.tooltip, /temporarily bypassed for this file/);
  assert.match(display.tooltip, /ends when the file is closed or VS Code restarts/);
  assert.match(display.tooltip, /Click to open the menu and choose Restore SENSITIVE File Protection/);
});

test("disabled, workspace-off, paused, and missing-key states take precedence over ready", () => {
  assert.equal(buildStatusBarDisplay({ ...readyState, enabled: false }).text, "$(circle-slash) DeepComplete · Disabled");
  assert.equal(
    buildStatusBarDisplay({ ...readyState, disableInWorkspace: true }).text,
    "$(circle-slash) DeepComplete · Workspace Off",
  );

  const paused = buildStatusBarDisplay({ ...readyState, pausedUntil: Date.UTC(2026, 11, 20, 0, 15, 0) });
  assert.equal(paused.text, "$(debug-pause) DeepComplete · Paused");
  assert.match(paused.tooltip, /paused until 00:15:00 UTC/);

  assert.equal(buildStatusBarDisplay({ ...readyState, hasApiKey: false }).text, "$(key) DeepComplete · Set API Key");
});

test("a failure state shows a warning icon while preserving model/mode and usage context", () => {
  const failure: CompletionFailure = {
    kind: "rate-limit",
    message: "slow down",
    status: 429,
    occurredAt: 0,
    retryAt: 6000,
  };
  const display = buildStatusBarDisplay({ ...readyState, failure });

  assert.equal(display.text, "$(warning) DeepComplete · Flash · Auto");
  assert.match(display.tooltip, /Rate limited \(429\)/);
  assert.match(display.tooltip, /Usage: 1 request/);
});

test("active requests take precedence over every idle state", () => {
  const display = buildStatusBarDisplay({
    ...readyState,
    active: true,
    enabled: false,
    hasApiKey: false,
    disableInWorkspace: true,
    pausedUntil: 1000,
  });

  assert.equal(display.text, "$(sync~spin) DeepComplete · Flash · Auto");
  assert.match(display.tooltip, /requesting an autocomplete suggestion/);
});

test("disabled, workspace-off, paused, and missing-key states follow their precedence order", () => {
  const pausedUntil = Date.UTC(2026, 11, 20, 0, 15, 0);

  assert.equal(
    buildStatusBarDisplay({
      ...readyState,
      enabled: false,
      disableInWorkspace: true,
      pausedUntil,
      hasApiKey: false,
    }).text,
    "$(circle-slash) DeepComplete · Disabled",
  );
  assert.equal(
    buildStatusBarDisplay({ ...readyState, disableInWorkspace: true, pausedUntil, hasApiKey: false }).text,
    "$(circle-slash) DeepComplete · Workspace Off",
  );
  assert.equal(
    buildStatusBarDisplay({ ...readyState, pausedUntil, hasApiKey: false }).text,
    "$(debug-pause) DeepComplete · Paused",
  );
  assert.equal(
    buildStatusBarDisplay({
      ...readyState,
      hasApiKey: false,
      failure: { kind: "auth", message: "Unauthorized", status: 401, occurredAt: 0 },
    }).text,
    "$(key) DeepComplete · Set API Key",
  );
});

test("ready status handles empty usage, manual mode, and no disabled languages", () => {
  const display = buildStatusBarDisplay({
    ...readyState,
    triggerMode: "manual",
    model: "custom-model",
    disabledLanguages: [],
    usage: createEmptyUsageState(),
  });

  assert.equal(display.text, "$(hubot) DeepComplete · custom-model · Manual");
  assert.match(display.tooltip, /Usage: No requests recorded yet\./);
  assert.equal(display.tooltip.includes("Disabled languages:"), false);
});

test("auth and configuration failures use the warning state and explanatory tooltip", () => {
  const auth = buildStatusBarDisplay({
    ...readyState,
    failure: { kind: "auth", message: "Unauthorized", status: 401, occurredAt: 0 },
  });
  const configuration = buildStatusBarDisplay({
    ...readyState,
    failure: { kind: "configuration", message: "bad model", status: 400, occurredAt: 0 },
  });

  assert.equal(auth.text, "$(warning) DeepComplete · Flash · Auto");
  assert.match(auth.tooltip, /API key was rejected \(401\)/);
  assert.match(configuration.tooltip, /Request settings were rejected \(400\)/);
});
