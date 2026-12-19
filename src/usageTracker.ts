import { FimUsage } from "./fimClient";
import { createEmptyUsageState, normalizeUsageState, recordUsage, UsageState } from "./usageModel";

export const usageStateKey = "deepcomplete.usage.v1";

export interface UsagePersistence {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): PromiseLike<void>;
}

export class UsageTracker {
  private state: UsageState;
  private persistenceQueue: Promise<void> = Promise.resolve();
  private readonly listeners = new Set<() => void>();

  public constructor(
    private readonly persistence: UsagePersistence,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.state = normalizeUsageState(persistence.get<unknown>(usageStateKey));
  }

  public getState(): UsageState {
    return this.state;
  }

  public onDidChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public record(model: string, usage: FimUsage): Promise<void> {
    this.state = recordUsage(this.state, model, usage, this.now());
    this.notify();
    return this.persist();
  }

  public reset(): Promise<void> {
    this.state = createEmptyUsageState();
    this.notify();
    return this.persist();
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private persist(): Promise<void> {
    const snapshot = this.state;
    const next = this.persistenceQueue
      .catch(() => undefined)
      .then(() => this.persistence.update(usageStateKey, snapshot))
      .then(() => undefined)
      .catch((error: unknown) => {
        console.error("DeepComplete failed to persist usage statistics", error);
      });

    this.persistenceQueue = next;
    return next;
  }
}
