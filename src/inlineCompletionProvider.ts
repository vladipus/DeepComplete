import * as vscode from "vscode";
import { normalizeApiKey } from "./apiKeyStorage";
import { looksLikeBinaryText } from "./binaryDetection";
import { CompletionHealth } from "./completionHealth";
import { configurationSection, DeepCompleteSettings, readDeepCompleteSettings } from "./config";
import { selectFimContext, TextWindowSource } from "./documentContext";
import { FimCompletionOptions, FimCompletionResult, requestFimCompletion } from "./fimClient";
import { ProxySettings } from "./httpProxy";
import { PauseController } from "./pauseController";
import { isPathExcluded } from "./pathExclusions";
import { readProxySettings as readHttpProxySettings } from "./proxyConfig";
import { RequestActivity } from "./requestActivity";
import { UsageTracker } from "./usageTracker";

type CompletionRequester = (options: FimCompletionOptions, abortSignal?: AbortSignal) => Promise<FimCompletionResult>;
type ApiKeyReader = () => PromiseLike<string | undefined>;

interface InlineCompletionProviderDependencies {
  readSettings?: () => DeepCompleteSettings;
  getApiKey?: ApiKeyReader;
  requestCompletion?: CompletionRequester;
  requestActivity?: RequestActivity;
  usageTracker?: UsageTracker;
  health?: CompletionHealth;
  pause?: PauseController;
  readProxySettings?: () => ProxySettings;
}

export class DeepCompleteInlineCompletionProvider implements vscode.InlineCompletionItemProvider {
  private readonly readSettings: () => DeepCompleteSettings;
  private readonly getApiKey: ApiKeyReader;
  private readonly requestCompletion: CompletionRequester;
  private readonly requestActivity?: RequestActivity;
  private readonly usageTracker?: UsageTracker;
  private readonly health?: CompletionHealth;
  private readonly pause?: PauseController;
  private readonly readProxySettings: () => ProxySettings;
  private missingApiKeyWarningShown = false;
  private excludedDocumentWarningShown = false;

  public constructor(dependencies: InlineCompletionProviderDependencies = {}) {
    this.readSettings =
      dependencies.readSettings ?? (() => readDeepCompleteSettings(vscode.workspace.getConfiguration(configurationSection)));
    this.getApiKey = dependencies.getApiKey ?? (async () => undefined);
    this.requestCompletion = dependencies.requestCompletion ?? requestFimCompletion;
    this.requestActivity = dependencies.requestActivity;
    this.usageTracker = dependencies.usageTracker;
    this.health = dependencies.health;
    this.pause = dependencies.pause;
    this.readProxySettings =
      dependencies.readProxySettings ?? (() => readHttpProxySettings(vscode.workspace.getConfiguration("http")));
  }

  public async provideInlineCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position,
    context: vscode.InlineCompletionContext,
    token: vscode.CancellationToken,
  ): Promise<vscode.InlineCompletionItem[] | undefined> {
    const settings = this.readSettings();
    if (this.pause?.isPaused) {
      return undefined;
    }

    if (!shouldRequestCompletion(settings, context.triggerKind, document.languageId)) {
      return undefined;
    }

    if (this.isExcluded(document, settings)) {
      if (context.triggerKind !== vscode.InlineCompletionTriggerKind.Automatic) {
        await this.showExcludedDocumentWarning();
      }
      return undefined;
    }

    let apiKey: string;
    try {
      apiKey = normalizeApiKey(await this.getApiKey());
    } catch (error) {
      await this.reportError(error, context.triggerKind, token);
      return undefined;
    }

    if (!apiKey) {
      await this.showMissingApiKeyWarning(context.triggerKind);
      return undefined;
    }

    if (context.triggerKind === vscode.InlineCompletionTriggerKind.Automatic && this.health?.shouldSkipAutomatic()) {
      return undefined;
    }

    if (context.triggerKind === vscode.InlineCompletionTriggerKind.Automatic) {
      const shouldContinue = await waitForDebounce(settings.debounceMs, token);
      if (!shouldContinue) {
        return undefined;
      }
    }

    const completion = await this.fetchCompletion(
      document,
      position,
      context,
      settings,
      apiKey,
      context.triggerKind,
      token,
    );
    if (!completion || token.isCancellationRequested) {
      return undefined;
    }

    const selectedCompletion = context.selectedCompletionInfo;
    const insertText = selectedCompletion ? `${selectedCompletion.text}${completion}` : completion;
    const range = selectedCompletion?.range ?? new vscode.Range(position, position);

    return [new vscode.InlineCompletionItem(insertText, range)];
  }

  private isExcluded(document: vscode.TextDocument, settings: DeepCompleteSettings): boolean {
    if (settings.excludedGlobs.length === 0) {
      return false;
    }

    return [vscode.workspace.asRelativePath(document.uri, false), document.uri.path].some((candidatePath) =>
      isPathExcluded(candidatePath, settings.excludedGlobs),
    );
  }

  private async fetchCompletion(
    document: vscode.TextDocument,
    position: vscode.Position,
    context: vscode.InlineCompletionContext,
    settings: DeepCompleteSettings,
    apiKey: string,
    triggerKind: vscode.InlineCompletionTriggerKind,
    token: vscode.CancellationToken,
  ): Promise<string | undefined> {
    const abortController = new AbortController();
    const cancellation = token.onCancellationRequested(() => abortController.abort());

    try {
      const selectedCompletion = context.selectedCompletionInfo;
      const selectedReplacement = selectedCompletion
        ? {
            startOffset: document.offsetAt(selectedCompletion.range.start),
            endOffset: document.offsetAt(selectedCompletion.range.end),
            text: selectedCompletion.text,
          }
        : undefined;
      const { prefix, suffix } = selectFimContext(
        createDocumentTextSource(document),
        document.offsetAt(position),
        settings.maxPrefixChars,
        settings.maxSuffixChars,
        selectedReplacement,
      );
      if (looksLikeBinaryText(prefix) || looksLikeBinaryText(suffix)) {
        return undefined;
      }

      const finishRequestActivity = this.requestActivity?.start() ?? (() => undefined);
      try {
        const result = await this.requestCompletion(
          {
            apiKey,
            baseUrl: settings.baseUrl,
            model: settings.model,
            prefix,
            suffix,
            maxTokens: settings.maxTokens,
            temperature: settings.temperature,
            timeoutMs: settings.timeoutMs,
            stopSequences: settings.stopSequences,
            proxy: this.readProxySettings(),
          },
          abortController.signal,
        );
        if (result.usage) {
          void this.usageTracker?.record(settings.model, result.usage);
        }
        this.health?.recordSuccess();
        return result.text;
      } finally {
        finishRequestActivity();
      }
    } catch (error) {
      if (!token.isCancellationRequested) {
        this.health?.recordFailure(error);
      }
      await this.reportError(error, triggerKind, token);
      return undefined;
    } finally {
      cancellation.dispose();
    }
  }

  private async reportError(
    error: unknown,
    triggerKind: vscode.InlineCompletionTriggerKind,
    token: vscode.CancellationToken,
  ): Promise<void> {
    if (token.isCancellationRequested) {
      return;
    }

    console.error("DeepComplete request failed", error);
    if (triggerKind !== vscode.InlineCompletionTriggerKind.Automatic) {
      await vscode.window.showErrorMessage(`DeepComplete request failed: ${readErrorMessage(error)}`);
    }
  }

  private async showMissingApiKeyWarning(triggerKind: vscode.InlineCompletionTriggerKind): Promise<void> {
    if (triggerKind === vscode.InlineCompletionTriggerKind.Automatic || this.missingApiKeyWarningShown) {
      return;
    }

    this.missingApiKeyWarningShown = true;
    const selection = await vscode.window.showWarningMessage(
      "DeepComplete needs a DeepSeek API key. The key is stored in VS Code SecretStorage, not settings.json.",
      "Set API Key",
    );

    if (selection === "Set API Key") {
      await vscode.commands.executeCommand("deepcomplete.setApiKey");
    }
  }

  private async showExcludedDocumentWarning(): Promise<void> {
    if (this.excludedDocumentWarningShown) {
      return;
    }

    this.excludedDocumentWarningShown = true;
    const selection = await vscode.window.showWarningMessage(
      "DeepComplete skipped this file because it matches deepcomplete.excludedGlobs.",
      "Open Settings",
    );

    if (selection === "Open Settings") {
      await vscode.commands.executeCommand("deepcomplete.openSettings");
    }
  }
}

function createDocumentTextSource(document: vscode.TextDocument): TextWindowSource {
  const lastLine = document.lineAt(document.lineCount - 1);

  return {
    length: document.offsetAt(lastLine.range.end),
    slice(start: number, end: number): string {
      return document.getText(new vscode.Range(document.positionAt(start), document.positionAt(end)));
    },
  };
}

function shouldRequestCompletion(
  settings: DeepCompleteSettings,
  triggerKind: vscode.InlineCompletionTriggerKind,
  languageId: string,
): boolean {
  if (!settings.enabled || settings.disableInWorkspace) {
    return false;
  }

  if (settings.disabledLanguages.includes(languageId.toLowerCase())) {
    return false;
  }

  return settings.triggerMode !== "manual" || triggerKind !== vscode.InlineCompletionTriggerKind.Automatic;
}

function readErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function waitForDebounce(delayMs: number, token: vscode.CancellationToken): Promise<boolean> {
  if (delayMs <= 0) {
    return Promise.resolve(!token.isCancellationRequested);
  }

  return new Promise((resolve) => {
    let finished = false;
    const state: { cancellation?: vscode.Disposable } = {};
    const finish = (shouldContinue: boolean) => {
      if (finished) {
        return;
      }

      finished = true;
      clearTimeout(timer);
      state.cancellation?.dispose();
      resolve(shouldContinue);
    };
    const timer = setTimeout(() => finish(true), delayMs);
    const cancellation = token.onCancellationRequested(() => finish(false));
    state.cancellation = cancellation;
    if (finished) {
      cancellation.dispose();
    }
  });
}
