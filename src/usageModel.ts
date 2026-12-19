import { FimUsage } from "./fimClient";

export interface ModelPricing {
  cacheHitUsdPerMillion: number;
  cacheMissUsdPerMillion: number;
  outputUsdPerMillion: number;
}

// DeepSeek off-peak USD prices per million tokens, verified December 2026.
export const modelPricing: Readonly<Record<string, ModelPricing>> = {
  "deepseek-flash": {
    cacheHitUsdPerMillion: 0.003,
    cacheMissUsdPerMillion: 0.15,
    outputUsdPerMillion: 0.6,
  },
  "deepseek-v4-pro": {
    cacheHitUsdPerMillion: 0.022,
    cacheMissUsdPerMillion: 0.66,
    outputUsdPerMillion: 1.98,
  },
};

export interface UsageTotals {
  requests: number;
  promptTokens: number;
  completionTokens: number;
  cacheHitTokens: number;
  cacheMissTokens: number;
  estimatedCostUsd: number;
  unpricedRequests: number;
}

export interface UsageState {
  models: Record<string, UsageTotals>;
}

export type UsageMenuAction = "resetUsage";

export interface UsageMenuItem {
  action?: UsageMenuAction;
  label: string;
  description?: string;
  detail?: string;
}

export function isPeakPricing(date: Date): boolean {
  const day = date.getUTCDay();
  if (day === 0 || day === 6) {
    return false;
  }

  const hour = date.getUTCHours();
  return (hour >= 1 && hour < 4) || (hour >= 6 && hour < 10);
}

export function estimateUsageCostUsd(model: string, usage: FimUsage, at: Date): number | undefined {
  const pricing = modelPricing[model.trim().toLowerCase()];
  if (!pricing) {
    return undefined;
  }

  const multiplier = isPeakPricing(at) ? 2 : 1;
  const cost =
    ((usage.cacheHitTokens * pricing.cacheHitUsdPerMillion +
      usage.cacheMissTokens * pricing.cacheMissUsdPerMillion +
      usage.completionTokens * pricing.outputUsdPerMillion) /
      1_000_000) *
    multiplier;

  return roundUsd(cost);
}

export function createEmptyUsageState(): UsageState {
  return { models: {} };
}

export function normalizeUsageState(value: unknown): UsageState {
  if (!isRecord(value) || !isRecord(value.models)) {
    return createEmptyUsageState();
  }

  const models: Record<string, UsageTotals> = {};
  for (const [model, rawTotals] of Object.entries(value.models)) {
    if (model.length === 0 || !isRecord(rawTotals)) {
      continue;
    }

    const requests = readNonNegativeNumber(rawTotals.requests) ?? 0;
    if (requests === 0) {
      continue;
    }

    models[model] = {
      requests,
      promptTokens: readNonNegativeNumber(rawTotals.promptTokens) ?? 0,
      completionTokens: readNonNegativeNumber(rawTotals.completionTokens) ?? 0,
      cacheHitTokens: readNonNegativeNumber(rawTotals.cacheHitTokens) ?? 0,
      cacheMissTokens: readNonNegativeNumber(rawTotals.cacheMissTokens) ?? 0,
      estimatedCostUsd: readNonNegativeNumber(rawTotals.estimatedCostUsd) ?? 0,
      unpricedRequests: readNonNegativeNumber(rawTotals.unpricedRequests) ?? 0,
    };
  }

  return { models };
}

export function recordUsage(state: UsageState, model: string, usage: FimUsage, at: Date = new Date()): UsageState {
  const normalizedModel = model.trim().length > 0 ? model.trim() : "unknown";
  const existing = state.models[normalizedModel] ?? createEmptyTotals();
  const estimatedCost = estimateUsageCostUsd(normalizedModel, usage, at);

  const nextTotals: UsageTotals = {
    requests: existing.requests + 1,
    promptTokens: existing.promptTokens + usage.promptTokens,
    completionTokens: existing.completionTokens + usage.completionTokens,
    cacheHitTokens: existing.cacheHitTokens + usage.cacheHitTokens,
    cacheMissTokens: existing.cacheMissTokens + usage.cacheMissTokens,
    estimatedCostUsd: roundUsd(existing.estimatedCostUsd + (estimatedCost ?? 0)),
    unpricedRequests: existing.unpricedRequests + (estimatedCost === undefined ? 1 : 0),
  };

  return {
    models: {
      ...state.models,
      [normalizedModel]: nextTotals,
    },
  };
}

export function summarizeUsage(state: UsageState): UsageTotals {
  const totals = createEmptyTotals();

  for (const modelTotals of Object.values(state.models)) {
    totals.requests += modelTotals.requests;
    totals.promptTokens += modelTotals.promptTokens;
    totals.completionTokens += modelTotals.completionTokens;
    totals.cacheHitTokens += modelTotals.cacheHitTokens;
    totals.cacheMissTokens += modelTotals.cacheMissTokens;
    totals.estimatedCostUsd = roundUsd(totals.estimatedCostUsd + modelTotals.estimatedCostUsd);
    totals.unpricedRequests += modelTotals.unpricedRequests;
  }

  return totals;
}

export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    return "$0.0000";
  }

  return amount < 1 ? `$${amount.toFixed(4)}` : `$${amount.toFixed(2)}`;
}

export function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

export function formatUsageBrief(state: UsageState): string {
  const summary = summarizeUsage(state);
  if (summary.requests === 0) {
    return "No requests recorded yet";
  }

  const unpricedSuffix = summary.unpricedRequests > 0 ? " · some models unpriced" : "";
  return `${formatRequests(summary.requests)} · ~${formatUsd(summary.estimatedCostUsd)} estimated${unpricedSuffix}`;
}

export function buildUsageMenuItems(state: UsageState): UsageMenuItem[] {
  const summary = summarizeUsage(state);
  const items: UsageMenuItem[] = [
    {
      label: "$(dashboard) All requests",
      description: formatUsageBrief(state),
      detail:
        summary.requests === 0
          ? "Usage is recorded locally from successful API responses."
          : formatTotalsDetail(summary),
    },
  ];

  for (const [model, totals] of Object.entries(state.models).sort(([first], [second]) => first.localeCompare(second))) {
    items.push({
      label: `$(hubot) ${model}`,
      description: `${formatRequests(totals.requests)} · ${
        totals.unpricedRequests === totals.requests
          ? "cost unavailable"
          : `~${formatUsd(totals.estimatedCostUsd)} estimated${totals.unpricedRequests > 0 ? " (partial)" : ""}`
      }`,
      detail: formatTotalsDetail(totals),
    });
  }

  if (summary.requests > 0) {
    items.push({
      action: "resetUsage",
      label: "$(trash) Reset Usage Counters",
      description: "Clear local request, token, and cost statistics",
    });
  }

  return items;
}

function formatTotalsDetail(totals: UsageTotals): string {
  const cacheHitPercent =
    totals.promptTokens > 0 ? Math.round((totals.cacheHitTokens / totals.promptTokens) * 100) : 0;
  const unpriced = totals.unpricedRequests > 0 ? ` · ${totals.unpricedRequests} unpriced requests` : "";

  return `${formatCount(totals.promptTokens)} input tokens (${cacheHitPercent}% cached) · ${formatCount(totals.completionTokens)} output tokens${unpriced}`;
}

function formatRequests(count: number): string {
  return `${formatCount(count)} ${count === 1 ? "request" : "requests"}`;
}

function createEmptyTotals(): UsageTotals {
  return {
    requests: 0,
    promptTokens: 0,
    completionTokens: 0,
    cacheHitTokens: 0,
    cacheMissTokens: 0,
    estimatedCostUsd: 0,
    unpricedRequests: 0,
  };
}

function roundUsd(value: number): number {
  return Math.round(value * 100_000_000) / 100_000_000;
}

function readNonNegativeNumber(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return undefined;
  }

  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
