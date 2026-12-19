import * as vscode from "vscode";
import { CompletionHealth } from "./completionHealth";
import {
  configurationSection,
  DeepCompleteSettings,
  readDeepCompleteSettings,
  TriggerMode,
} from "./config";
import { PauseController } from "./pauseController";
import { RequestActivity } from "./requestActivity";
import { buildStatusBarDisplay } from "./statusBarModel";
import { createEmptyUsageState } from "./usageModel";
import { UsageTracker } from "./usageTracker";

interface StatusBarControllerDependencies {
  readSettings?: () => DeepCompleteSettings;
  getApiKey?: () => PromiseLike<string | undefined>;
  health?: CompletionHealth;
  pause?: PauseController;
  usageTracker?: UsageTracker;
  getSensitiveState?: () => { blocked: boolean; overridden: boolean };
}

interface StatusBarState {
  enabled: boolean;
  hasApiKey: boolean;
  triggerMode: TriggerMode;
  model: string;
  disableInWorkspace: boolean;
  disabledLanguages: string[];
  sensitiveFile: boolean;
  sensitiveOverride: boolean;
}

export class StatusBarController implements vscode.Disposable {
  private readonly item: vscode.StatusBarItem;
  private readonly unsubscribe: () => void;
  private readonly unsubscribeHealth?: () => void;
  private readonly unsubscribePause?: () => void;
  private readonly unsubscribeUsage?: () => void;
  private readonly readSettings: () => DeepCompleteSettings;
  private readonly getApiKey: () => PromiseLike<string | undefined>;
  private readonly health?: CompletionHealth;
  private readonly pause?: PauseController;
  private readonly usageTracker?: UsageTracker;
  private readonly getSensitiveState: () => { blocked: boolean; overridden: boolean };
  private state: StatusBarState = {
    enabled: true,
    hasApiKey: false,
    triggerMode: "manual",
    model: "deepseek-flash",
    disableInWorkspace: false,
    disabledLanguages: [],
    sensitiveFile: false,
    sensitiveOverride: false,
  };
  private refreshRevision = 0;
  private disposed = false;

  public constructor(
    private readonly requestActivity: RequestActivity,
    dependencies: StatusBarControllerDependencies = {},
  ) {
    this.readSettings =
      dependencies.readSettings ?? (() => readDeepCompleteSettings(vscode.workspace.getConfiguration(configurationSection)));
    this.getApiKey = dependencies.getApiKey ?? (async () => undefined);
    this.health = dependencies.health;
    this.pause = dependencies.pause;
    this.usageTracker = dependencies.usageTracker;
    this.getSensitiveState = dependencies.getSensitiveState ?? (() => ({ blocked: false, overridden: false }));

    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    this.unsubscribe = this.requestActivity.onDidChange(() => this.render());
    this.unsubscribeHealth = this.health?.onDidChange(() => this.render());
    this.unsubscribePause = this.pause?.onDidChange(() => this.render());
    this.unsubscribeUsage = this.usageTracker?.onDidChange(() => this.render());
    this.render();
    this.item.show();
    void this.refresh();
  }

  public async refresh(): Promise<void> {
    const revision = ++this.refreshRevision;

    try {
      const [settings, apiKey, sensitiveState] = await Promise.all([
        Promise.resolve().then(() => this.readSettings()),
        Promise.resolve(this.getApiKey()),
        Promise.resolve().then(() => this.getSensitiveState()),
      ]);
      if (this.disposed || revision !== this.refreshRevision) {
        return;
      }

      this.state = {
        enabled: settings.enabled,
        hasApiKey: Boolean(apiKey?.trim()),
        triggerMode: settings.triggerMode,
        model: settings.model,
        disableInWorkspace: settings.disableInWorkspace,
        disabledLanguages: settings.disabledLanguages,
        sensitiveFile: sensitiveState.blocked,
        sensitiveOverride: sensitiveState.overridden,
      };
    } catch (error) {
      console.error("DeepComplete status bar refresh failed", error);
      return;
    }

    this.render();
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;
    this.unsubscribe();
    this.unsubscribeHealth?.();
    this.unsubscribePause?.();
    this.unsubscribeUsage?.();
    this.item.dispose();
  }

  private render(): void {
    const display = buildStatusBarDisplay({
      active: this.requestActivity.isActive,
      ...this.state,
      pausedUntil: this.pause?.pauseUntil,
      failure: this.health?.currentFailure,
      usage: this.usageTracker?.getState() ?? createEmptyUsageState(),
    });

    this.item.text = display.text;
    this.item.tooltip = display.tooltip;
    this.item.command = this.state.sensitiveFile
      ? "deepcomplete.overrideSensitiveFile"
      : this.state.sensitiveOverride
        ? "deepcomplete.revokeSensitiveFileOverride"
        : "deepcomplete.openSettingsMenu";
  }
}
