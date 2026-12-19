import { CompletionFailure, describeCompletionFailure } from "./completionHealth";
import { TriggerMode } from "./config";
import { formatUsageBrief, UsageState } from "./usageModel";

export interface StatusBarModelState {
  active: boolean;
  enabled: boolean;
  hasApiKey: boolean;
  disableInWorkspace: boolean;
  triggerMode: TriggerMode;
  model: string;
  disabledLanguages: readonly string[];
  sensitiveFile: boolean;
  sensitiveOverride: boolean;
  pausedUntil?: number;
  failure?: CompletionFailure;
  usage: UsageState;
}

export interface StatusBarDisplay {
  text: string;
  tooltip: string;
}

export function formatModelLabel(model: string): string {
  const normalized = model.trim().toLowerCase();
  let label: string;

  if (normalized === "deepseek-flash") {
    label = "Flash";
  } else if (normalized === "deepseek-v4-pro") {
    label = "V4 Pro";
  } else {
    label = model.trim() || "Unknown Model";
  }

  return label.length > 24 ? `${label.slice(0, 23)}…` : label;
}

export function buildStatusBarDisplay(state: StatusBarModelState): StatusBarDisplay {
  const modelLabel = formatModelLabel(state.model);
  const modeLabel = state.triggerMode === "automatic" ? "Auto" : "Manual";
  const compactState = `${modelLabel} · ${modeLabel}`;
  const usageLine = `Usage: ${formatUsageBrief(state.usage)}.`;

  if (state.active) {
    return {
      text: `$(sync~spin) DeepComplete · ${compactState}`,
      tooltip: `DeepComplete is requesting an autocomplete suggestion.\n${usageLine}`,
    };
  }

  if (state.sensitiveFile) {
    return {
      text: "$(lock) DeepComplete · SENSITIVE",
      tooltip: `DeepComplete is disabled for this file because it matches the sensitive-file block list or contains binary-looking content. Completions are skipped in both manual and automatic modes.\n${usageLine}\nAdjust deepcomplete.excludedGlobs in settings to allow it permanently. Click to open the menu and review a temporary override for this open file.`,
    };
  }

  if (state.sensitiveOverride) {
    return {
      text: "$(unlock) DeepComplete · SENSITIVE OVERRIDE",
      tooltip: `Sensitive-file protection is temporarily bypassed for this file. This one-time allowance ends when the file is closed or VS Code restarts.\n${usageLine}\nClick to open the menu and choose Restore SENSITIVE File Protection to revoke it.`,
    };
  }

  if (!state.enabled) {
    return {
      text: "$(circle-slash) DeepComplete · Disabled",
      tooltip: `DeepComplete is disabled in settings. Click to open the menu.\n${usageLine}`,
    };
  }

  if (state.disableInWorkspace) {
    return {
      text: "$(circle-slash) DeepComplete · Workspace Off",
      tooltip: `DeepComplete is disabled for this workspace by workspace settings. Click to open the menu.\n${usageLine}`,
    };
  }

  if (state.pausedUntil !== undefined) {
    const pauseTime = new Date(state.pausedUntil).toISOString().slice(11, 19);
    return {
      text: "$(debug-pause) DeepComplete · Paused",
      tooltip: `DeepComplete is paused until ${pauseTime} UTC. Click to open the menu.\n${usageLine}`,
    };
  }

  if (!state.hasApiKey) {
    return {
      text: "$(key) DeepComplete · Set API Key",
      tooltip: "No DeepSeek API key is stored. Click to open the menu and set one. It is stored in VS Code SecretStorage.",
    };
  }

  if (state.failure) {
    return {
      text: `$(warning) DeepComplete · ${compactState}`,
      tooltip: `${describeCompletionFailure(state.failure)}\n${usageLine}\nClick to open the menu.`,
    };
  }

  const disabledLanguages =
    state.disabledLanguages.length > 0
      ? `Disabled languages: ${state.disabledLanguages.join(", ")}.\n`
      : "";

  return {
    text: `$(hubot) DeepComplete · ${compactState}`,
    tooltip: `DeepComplete is ready in ${state.triggerMode} mode with ${state.model}.\n${usageLine}\n${disabledLanguages}Click to open the menu.`,
  };
}
