export class PauseController {
  private pauseUntilMs?: number;
  private timer?: ReturnType<typeof setTimeout>;
  private readonly listeners = new Set<() => void>();

  public constructor(private readonly now: () => number = Date.now) {}

  public get isPaused(): boolean {
    return this.pauseUntilMs !== undefined && this.now() < this.pauseUntilMs;
  }

  public get pauseUntil(): number | undefined {
    return this.isPaused ? this.pauseUntilMs : undefined;
  }

  public onDidChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public pauseFor(durationMs: number): void {
    if (!Number.isFinite(durationMs) || durationMs <= 0) {
      this.resume();
      return;
    }

    this.clearTimer();
    this.pauseUntilMs = this.now() + durationMs;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.pauseUntilMs = undefined;
      this.notify();
    }, durationMs);
    this.notify();
  }

  public resume(): void {
    const wasPaused = this.pauseUntilMs !== undefined;
    this.clearTimer();
    this.pauseUntilMs = undefined;

    if (wasPaused) {
      this.notify();
    }
  }

  public dispose(): void {
    this.clearTimer();
    this.pauseUntilMs = undefined;
    this.listeners.clear();
  }

  private clearTimer(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
