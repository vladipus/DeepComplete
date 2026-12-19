import { FimRequestError } from "./fimClient";

export type CompletionFailureKind = "auth" | "rate-limit" | "server" | "network" | "configuration";

export interface CompletionFailure {
  kind: CompletionFailureKind;
  message: string;
  status?: number;
  occurredAt: number;
  retryAt?: number;
}

export type CompletionHealthListener = (failure: CompletionFailure | undefined) => void;

const BASE_BACKOFF_MS = 2000;
const MAX_BACKOFF_MS = 5 * 60 * 1000;
const MAX_RETRY_AFTER_MS = 60 * 60 * 1000;
const MAX_FAILURE_MESSAGE_CHARS = 400;

export class CompletionHealth {
  private failure?: CompletionFailure;
  private transientFailureCount = 0;
  private readonly listeners = new Set<CompletionHealthListener>();

  public constructor(private readonly now: () => number = Date.now) {}

  public get currentFailure(): CompletionFailure | undefined {
    return this.failure;
  }

  public onDidChange(listener: CompletionHealthListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public shouldSkipAutomatic(): boolean {
    const failure = this.failure;
    if (!failure) {
      return false;
    }

    if (failure.kind === "auth" || failure.kind === "configuration") {
      return true;
    }

    return (failure.retryAt ?? 0) > this.now();
  }

  public recordFailure(error: unknown): CompletionFailure {
    const occurredAt = this.now();
    const kind = classifyFailure(error);
    let retryAt: number | undefined;

    if (kind === "auth" || kind === "configuration") {
      this.transientFailureCount = 0;
    } else {
      this.transientFailureCount += 1;
      const retryAfterMs = error instanceof FimRequestError ? error.retryAfterMs : undefined;
      const delayMs =
        retryAfterMs !== undefined
          ? Math.min(Math.max(0, retryAfterMs), MAX_RETRY_AFTER_MS)
          : Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** Math.min(this.transientFailureCount - 1, 10));
      retryAt = occurredAt + delayMs;
    }

    const rawMessage = error instanceof Error ? error.message : String(error);
    this.failure = {
      kind,
      message:
        rawMessage.length > MAX_FAILURE_MESSAGE_CHARS
          ? `${rawMessage.slice(0, MAX_FAILURE_MESSAGE_CHARS)}…`
          : rawMessage,
      status: error instanceof FimRequestError ? error.status : undefined,
      occurredAt,
      retryAt,
    };
    this.notify();
    return this.failure;
  }

  public recordSuccess(): void {
    this.reset();
  }

  public reset(): void {
    if (!this.failure) {
      this.transientFailureCount = 0;
      return;
    }

    this.failure = undefined;
    this.transientFailureCount = 0;
    this.notify();
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener(this.failure);
    }
  }
}

export function classifyFailure(error: unknown): CompletionFailureKind {
  if (error instanceof FimRequestError && error.status !== undefined) {
    if (error.status === 401 || error.status === 403) {
      return "auth";
    }
    if (error.status === 429) {
      return "rate-limit";
    }
    if (error.status >= 500) {
      return "server";
    }
    return "configuration";
  }

  return "network";
}

export function describeCompletionFailure(failure: CompletionFailure, now: number = Date.now()): string {
  const statusSuffix = failure.status === undefined ? "" : ` (${failure.status})`;
  const titleByKind: Record<CompletionFailureKind, string> = {
    auth: "DeepComplete: API key was rejected",
    configuration: "DeepComplete: Request settings were rejected",
    "rate-limit": "DeepComplete: Rate limited",
    server: "DeepComplete: DeepSeek server error",
    network: "DeepComplete: Request failed",
  };

  let retryDetail: string;
  if (failure.kind === "auth") {
    retryDetail = "Automatic requests are paused until the API key changes.";
  } else if (failure.kind === "configuration") {
    retryDetail = "Automatic requests are paused until the API key or settings change.";
  } else if (failure.retryAt !== undefined && failure.retryAt > now) {
    const retryTime = new Date(failure.retryAt).toISOString().slice(11, 19);
    retryDetail = `Automatic requests paused until ${retryTime} UTC.`;
  } else {
    retryDetail = "Automatic requests will retry on the next typing pause.";
  }

  return `${titleByKind[failure.kind]}${statusSuffix}. ${retryDetail} ${failure.message}`;
}
