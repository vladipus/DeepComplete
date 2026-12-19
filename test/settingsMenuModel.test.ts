import assert from "node:assert/strict";
import test from "node:test";
import { defaultSettings } from "../src/config";
import {
  buildModelOptions,
  buildSettingsMenuItems,
  buildTriggerModeOptions,
} from "../src/settingsMenuModel";

const baseState = {
  hasApiKey: false,
  settings: {
    ...defaultSettings,
    triggerMode: "manual" as const,
    model: "deepseek-flash",
    disableInWorkspace: false,
    disabledLanguages: [...defaultSettings.disabledLanguages],
  },
  usageBrief: "No requests recorded yet",
  isPaused: false,
};

test("settings menu exposes core controls and no key-only actions when no key exists", () => {
  const items = buildSettingsMenuItems(baseState);

  assert.deepEqual(
    items.map((item) => item.action),
    [
      "setApiKey",
      "pauseRequests",
      "toggleWorkspace",
      "toggleEnabled",
      "chooseTriggerMode",
      "chooseModel",
      "viewUsage",
      "openSettings",
    ],
  );
  assert.equal(items[0].label, "$(key) Set API Key");
  assert.match(items[0].description ?? "", /SecretStorage/);
  assert.equal(items[1].label, "$(debug-pause) Pause for 15 Minutes");
  assert.match(items[4].label, /Trigger Mode: Manual/);
  assert.equal(items[5].label, "$(chip) Model: deepseek-flash");
  assert.equal(items[6].description, "No requests recorded yet");
});

test("settings menu shows current state and key-only actions when a key exists", () => {
  const items = buildSettingsMenuItems({
    ...baseState,
    hasApiKey: true,
    settings: {
      ...baseState.settings,
      enabled: false,
      triggerMode: "automatic",
      model: "deepseek-v4-pro",
    },
    usageBrief: "12 requests · ~$0.0042 estimated",
  });

  assert.deepEqual(
    items.map((item) => item.action),
    [
      "setApiKey",
      "testApiKey",
      "clearApiKey",
      "pauseRequests",
      "toggleWorkspace",
      "toggleEnabled",
      "chooseTriggerMode",
      "chooseModel",
      "viewUsage",
      "openSettings",
    ],
  );
  assert.equal(items[0].label, "$(key) Replace API Key");
  assert.equal(items[1].label, "$(beaker) Test API Key");
  assert.equal(items[2].label, "$(trash) Clear API Key");
  assert.equal(items[3].label, "$(debug-pause) Pause for 15 Minutes");
  assert.equal(items[5].label, "$(close) DeepComplete: Disabled");
  assert.match(items[6].label, /Trigger Mode: Automatic/);
  assert.equal(items[7].label, "$(chip) Model: deepseek-v4-pro");
  assert.equal(items[8].description, "12 requests · ~$0.0042 estimated");
});

test("pause, workspace, and language controls reflect the current editor and settings", () => {
  const pausedUntil = Date.UTC(2026, 11, 20, 0, 15, 0);
  const items = buildSettingsMenuItems({
    ...baseState,
    hasApiKey: true,
    settings: {
      ...baseState.settings,
      disableInWorkspace: true,
      disabledLanguages: ["markdown", "plaintext", "log"],
    },
    isPaused: true,
    pauseUntil: pausedUntil,
    languageId: "markdown",
  });

  const byAction = new Map(items.map((item) => [item.action, item]));
  assert.equal(byAction.get("resumeRequests")?.label, "$(debug-continue) Resume Requests");
  assert.equal(byAction.get("resumeRequests")?.description, "Paused until 00:15:00 UTC");
  assert.match(byAction.get("toggleWorkspace")?.label ?? "", /Workspace: Disabled/);
  assert.equal(byAction.get("toggleLanguage")?.label, "$(code) Enable Completions for markdown");
});

test("enabled toggle uses a checkmark when enabled", () => {
  const items = buildSettingsMenuItems(baseState);

  const toggle = items.find((item) => item.action === "toggleEnabled");
  assert.equal(toggle?.label, "$(check) DeepComplete: Enabled");
  assert.equal(toggle?.description, "Click to disable");
});

test("language action offers to disable an allowed language", () => {
  const items = buildSettingsMenuItems({
    ...baseState,
    settings: { ...baseState.settings, disabledLanguages: ["markdown", "plaintext", "log"] },
    languageId: "typescript",
  });

  const languageItem = items.find((item) => item.action === "toggleLanguage");
  assert.equal(languageItem?.label, "$(code) Disable Completions for typescript");
});

test("settings menu offers a temporary override at the top for a SENSITIVE file", () => {
  const items = buildSettingsMenuItems({ ...baseState, sensitiveFileState: "blocked" });

  assert.equal(items[0].action, "allowSensitiveFile");
  assert.equal(items[0].label, "$(unlock) Allow SENSITIVE File for This Session");
  assert.match(items[0].description ?? "", /Temporarily bypass sensitive-file protections/);
  assert.match(items[0].detail ?? "", /Ends when the file is closed or VS Code restarts/);
  assert.equal(items.filter((item) => item.action === "allowSensitiveFile").length, 1);
  assert.ok(items.some((item) => item.action === "setApiKey"));
});

test("settings menu offers to restore protection while an override is active", () => {
  const blockedItems = buildSettingsMenuItems(baseState);
  const overriddenItems = buildSettingsMenuItems({ ...baseState, sensitiveFileState: "overridden" });

  assert.equal(blockedItems.some((item) => item.action === "allowSensitiveFile"), false);
  assert.equal(overriddenItems[0].action, "revokeSensitiveFileOverride");
  assert.equal(overriddenItems[0].label, "$(lock) Restore SENSITIVE File Protection");
  assert.match(overriddenItems[0].description ?? "", /Revoke the temporary override/);
  assert.equal(overriddenItems.filter((item) => item.action === "revokeSensitiveFileOverride").length, 1);
});

test("trigger mode options explain the privacy difference", () => {
  const options = buildTriggerModeOptions();

  assert.deepEqual(
    options.map((option) => option.mode),
    ["manual", "automatic"],
  );
  assert.match(options[0].detail, /explicitly trigger/);
  assert.match(options[1].detail, /comfortable sending/);
});

test("model options expose Flash and V4 Pro with cost guidance", () => {
  const options = buildModelOptions();

  assert.deepEqual(
    options.map((option) => option.model),
    ["deepseek-flash", "deepseek-v4-pro"],
  );
  assert.match(options[0].description, /lower cost/);
  assert.match(options[1].description, /higher cost/);
});
