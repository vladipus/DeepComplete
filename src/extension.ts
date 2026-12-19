import * as vscode from "vscode";
import {
  apiKeySecretKey,
  normalizeApiKey,
  readStoredApiKey,
  SecretStore,
} from "./apiKeyStorage";
import { CompletionHealth } from "./completionHealth";
import {
  configurationSection,
  DeepCompleteSettings,
  legacyConfigurationSection,
  readDeepCompleteSettings,
  TriggerMode,
} from "./config";
import { isDocumentSensitive } from "./documentGuards";
import { requestFimCompletion } from "./fimClient";
import { DeepCompleteInlineCompletionProvider } from "./inlineCompletionProvider";
import {
  GlobalConfigurationAdapter,
  LegacyMigrationSummary,
  migrateLegacyConfiguration,
} from "./legacyMigration";
import { PauseController } from "./pauseController";
import { readProxySettings as readHttpProxySettings } from "./proxyConfig";
import { RequestActivity } from "./requestActivity";
import {
  buildModelOptions,
  buildSettingsMenuItems,
  buildTriggerModeOptions,
} from "./settingsMenuModel";
import { SensitiveOverrideStore } from "./sensitiveOverride";
import { runStartupNotices, StartupNoticeUi } from "./startupNotices";
import { StatusBarController } from "./statusBarController";
import { buildUsageMenuItems, formatUsageBrief } from "./usageModel";
import { UsageTracker } from "./usageTracker";

interface SettingsMenuContext {
  secrets: SecretStore;
  readSettings: () => DeepCompleteSettings;
  sensitiveOverrides: SensitiveOverrideStore;
  usageTracker: UsageTracker;
  health: CompletionHealth;
  pause: PauseController;
  onApiKeyChanged: () => void;
  refreshStatusBar: () => void;
}

const PAUSE_DURATION_MS = 15 * 60 * 1000;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const migrationSummary = await migrateLegacySettings(context);
  const usageTracker = new UsageTracker(context.globalState);
  const health = new CompletionHealth();
  const pause = new PauseController();
  const requestActivity = new RequestActivity();
  const readSettings = () => readDeepCompleteSettings(vscode.workspace.getConfiguration(configurationSection));
  const getApiKey = () => readStoredApiKey(context.secrets);
  const sensitiveOverrides = new SensitiveOverrideStore();
  const getSensitiveState = () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      return { blocked: false, overridden: false };
    }

    const overridden = sensitiveOverrides.isAllowed(editor.document.uri.toString());
    const sensitive = isDocumentSensitive(editor.document, readSettings().excludedGlobs);
    return {
      blocked: sensitive && !overridden,
      overridden: sensitive && overridden,
    };
  };
  const statusBarController = new StatusBarController(requestActivity, {
    readSettings,
    getApiKey,
    health,
    pause,
    usageTracker,
    getSensitiveState,
  });
  const provider = new DeepCompleteInlineCompletionProvider({
    readSettings,
    getApiKey,
    requestActivity,
    usageTracker,
    health,
    pause,
    isSensitiveOverride: (uri) => sensitiveOverrides.isAllowed(uri.toString()),
  });
  const refreshStatusBar = () => void statusBarController.refresh();
  let statusRefreshTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleSensitiveStatusRefresh = () => {
    if (statusRefreshTimer !== undefined) {
      clearTimeout(statusRefreshTimer);
    }
    statusRefreshTimer = setTimeout(() => {
      statusRefreshTimer = undefined;
      refreshStatusBar();
    }, 250);
  };
  const onApiKeyChanged = () => {
    health.reset();
    refreshStatusBar();
  };
  const menuContext: SettingsMenuContext = {
    secrets: context.secrets,
    readSettings,
    sensitiveOverrides,
    usageTracker,
    health,
    pause,
    onApiKeyChanged,
    refreshStatusBar,
  };

  context.subscriptions.push(
    statusBarController,
    pause,
    vscode.languages.registerInlineCompletionItemProvider({ pattern: "**" }, provider),
    vscode.commands.registerCommand("deepcomplete.triggerInlineCompletion", () =>
      vscode.commands.executeCommand("editor.action.inlineSuggest.trigger"),
    ),
    vscode.commands.registerCommand("deepcomplete.openSettings", () =>
      vscode.commands.executeCommand("workbench.action.openSettings", configurationSection),
    ),
    vscode.commands.registerCommand("deepcomplete.openSettingsMenu", () => openSettingsMenu(menuContext)),
    vscode.commands.registerCommand("deepcomplete.overrideSensitiveFile", () =>
      allowSensitiveFileForSession(readSettings, sensitiveOverrides, refreshStatusBar),
    ),
    vscode.commands.registerCommand("deepcomplete.revokeSensitiveFileOverride", () =>
      revokeSensitiveFileOverride(sensitiveOverrides, refreshStatusBar),
    ),
    vscode.commands.registerCommand("deepcomplete.setApiKey", () =>
      setApiKey(context.secrets, onApiKeyChanged),
    ),
    vscode.commands.registerCommand("deepcomplete.clearApiKey", () =>
      clearApiKey(context.secrets, onApiKeyChanged),
    ),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(configurationSection)) {
        health.reset();
        refreshStatusBar();
      }
    }),
    context.secrets.onDidChange(onApiKeyChanged),
    vscode.workspace.onDidCloseTextDocument((document) => {
      if (sensitiveOverrides.revoke(document.uri.toString())) {
        refreshStatusBar();
      }
    }),
    vscode.window.onDidChangeActiveTextEditor(() => refreshStatusBar()),
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.document === vscode.window.activeTextEditor?.document) {
        scheduleSensitiveStatusRefresh();
      }
    }),
    {
      dispose: () => {
        if (statusRefreshTimer !== undefined) {
          clearTimeout(statusRefreshTimer);
        }
      },
    },
  );

  void showPostActivationNotices(context, migrationSummary);
}

export function deactivate(): void {}

async function allowSensitiveFileForSession(
  readSettings: () => DeepCompleteSettings,
  overrides: SensitiveOverrideStore,
  refreshStatusBar: () => void,
): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showInformationMessage("Open a file before allowing a sensitive-file override.");
    return;
  }

  const document = editor.document;
  const documentKey = document.uri.toString();
  if (overrides.isAllowed(documentKey)) {
    void vscode.window.showInformationMessage(
      "DeepComplete already has a temporary sensitive-file override for this file.",
    );
    return;
  }

  const settings = readSettings();
  if (!isDocumentSensitive(document, settings.excludedGlobs)) {
    void vscode.window.showInformationMessage(
      "The active file is not blocked as SENSITIVE by DeepComplete.",
    );
    return;
  }

  const selected = await vscode.window.showWarningMessage(
    "Allow DeepComplete to send source from this sensitive file?",
    {
      modal: true,
      detail: `This file is blocked by DeepComplete's sensitive-file protections. Allowing it bypasses those protections for this open file only and may send credentials, secrets, binary data, or other sensitive content to ${settings.baseUrl}. This one-time allowance ends when the file is closed or VS Code restarts.`,
    },
    "Allow for This File",
  );
  if (selected !== "Allow for This File") {
    return;
  }

  overrides.allow(documentKey);
  refreshStatusBar();
}

function revokeSensitiveFileOverride(
  overrides: SensitiveOverrideStore,
  refreshStatusBar: () => void,
): void {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showInformationMessage("Open a file before revoking a sensitive-file override.");
    return;
  }

  if (!overrides.revoke(editor.document.uri.toString())) {
    void vscode.window.showInformationMessage(
      "No temporary sensitive-file override is active for this file.",
    );
    return;
  }

  refreshStatusBar();
}

async function openSettingsMenu(menu: SettingsMenuContext): Promise<void> {
  let hasApiKey: boolean;
  try {
    hasApiKey = (await readStoredApiKey(menu.secrets)).length > 0;
  } catch (error) {
    console.error("DeepComplete failed to read the stored API key", error);
    void vscode.window.showErrorMessage(`DeepComplete could not read the stored API key: ${readErrorMessage(error)}`);
    return;
  }

  const settings = menu.readSettings();
  const activeDocument = vscode.window.activeTextEditor?.document;
  const languageId = activeDocument?.languageId;
  const sensitiveFileState =
    activeDocument && isDocumentSensitive(activeDocument, settings.excludedGlobs)
      ? menu.sensitiveOverrides.isAllowed(activeDocument.uri.toString())
        ? "overridden"
        : "blocked"
      : undefined;
  const selected = await vscode.window.showQuickPick(
    buildSettingsMenuItems({
      hasApiKey,
      settings,
      usageBrief: formatUsageBrief(menu.usageTracker.getState()),
      isPaused: menu.pause.isPaused,
      pauseUntil: menu.pause.pauseUntil,
      languageId,
      sensitiveFileState,
    }),
    {
      title: "DeepComplete Settings",
      placeHolder: "Choose an action",
      matchOnDescription: false,
      matchOnDetail: false,
    },
  );

  if (!selected) {
    return;
  }

  switch (selected.action) {
    case "allowSensitiveFile":
      await allowSensitiveFileForSession(
        menu.readSettings,
        menu.sensitiveOverrides,
        menu.refreshStatusBar,
      );
      break;
    case "revokeSensitiveFileOverride":
      revokeSensitiveFileOverride(menu.sensitiveOverrides, menu.refreshStatusBar);
      break;
    case "setApiKey":
      await setApiKey(menu.secrets, menu.onApiKeyChanged);
      break;
    case "testApiKey":
      await testApiKey(menu);
      break;
    case "clearApiKey":
      await clearApiKey(menu.secrets, menu.onApiKeyChanged);
      break;
    case "pauseRequests":
      menu.pause.pauseFor(PAUSE_DURATION_MS);
      void vscode.window.showInformationMessage("DeepComplete paused for 15 minutes.");
      break;
    case "resumeRequests":
      menu.pause.resume();
      void vscode.window.showInformationMessage("DeepComplete resumed.");
      break;
    case "toggleWorkspace":
      await toggleWorkspaceOptOut(menu);
      break;
    case "toggleLanguage":
      if (languageId) {
        await toggleLanguageExclusion(menu, languageId);
      }
      break;
    case "toggleEnabled":
      await updateConfiguration(
        "enabled",
        !settings.enabled,
        `DeepComplete ${settings.enabled ? "disabled" : "enabled"}.`,
        menu.refreshStatusBar,
      );
      break;
    case "chooseTriggerMode":
      await chooseTriggerMode(settings.triggerMode, menu.refreshStatusBar);
      break;
    case "chooseModel":
      await chooseModel(settings.model, menu.refreshStatusBar);
      break;
    case "viewUsage":
      await showUsageDashboard(menu.usageTracker);
      break;
    case "openSettings":
      await vscode.commands.executeCommand("deepcomplete.openSettings");
      break;
  }
}

async function chooseTriggerMode(currentMode: TriggerMode, refreshStatusBar: () => void): Promise<void> {
  const modeOptions = buildTriggerModeOptions().map((option) => ({
    ...option,
    picked: option.mode === currentMode,
  }));
  const selected = await vscode.window.showQuickPick(modeOptions, {
    title: "DeepComplete: Trigger Mode",
    placeHolder: "Choose when completion requests are sent",
    matchOnDescription: false,
    matchOnDetail: false,
  });

  if (!selected || selected.mode === currentMode) {
    return;
  }

  if (selected.mode === "automatic") {
    const confirmation = await vscode.window.showWarningMessage(
      "Enable automatic DeepComplete requests? Source context will be sent after typing pauses, except for files matched by excludedGlobs.",
      { modal: true },
      "Enable Automatic Mode",
    );
    if (confirmation !== "Enable Automatic Mode") {
      return;
    }
  }

  await updateConfiguration(
    "triggerMode",
    selected.mode,
    `DeepComplete trigger mode set to ${selected.mode}.`,
    refreshStatusBar,
  );
}

async function chooseModel(currentModel: string, refreshStatusBar: () => void): Promise<void> {
  const modelOptions = buildModelOptions().map((option) => ({
    ...option,
    picked: option.model === currentModel,
  }));
  const selected = await vscode.window.showQuickPick(modelOptions, {
    title: "DeepComplete: Model",
    placeHolder: "Choose the model used for inline completions",
    matchOnDescription: false,
    matchOnDetail: false,
  });

  if (!selected || selected.model === currentModel) {
    return;
  }

  await updateConfiguration(
    "model",
    selected.model,
    `DeepComplete model set to ${selected.model}.`,
    refreshStatusBar,
  );
}

async function updateConfiguration(
  key: "enabled" | "triggerMode" | "model" | "disabledLanguages",
  value: unknown,
  successMessage: string,
  refreshStatusBar: () => void,
): Promise<boolean> {
  try {
    await vscode.workspace
      .getConfiguration(configurationSection)
      .update(key, value, vscode.ConfigurationTarget.Global);
    refreshStatusBar();
    void vscode.window.showInformationMessage(successMessage);
    return true;
  } catch (error) {
    console.error(`DeepComplete failed to update ${key}`, error);
    void vscode.window.showErrorMessage(`DeepComplete could not update ${key}: ${readErrorMessage(error)}`);
    return false;
  }
}

async function toggleWorkspaceOptOut(menu: SettingsMenuContext): Promise<void> {
  if (!vscode.workspace.workspaceFolders || vscode.workspace.workspaceFolders.length === 0) {
    void vscode.window.showWarningMessage("Open a workspace to use the per-workspace opt-out.");
    return;
  }

  const settings = menu.readSettings();
  try {
    await vscode.workspace
      .getConfiguration(configurationSection)
      .update("disableInWorkspace", !settings.disableInWorkspace, vscode.ConfigurationTarget.Workspace);
    menu.refreshStatusBar();
    void vscode.window.showInformationMessage(
      settings.disableInWorkspace
        ? "DeepComplete allowed in this workspace."
        : "DeepComplete disabled for this workspace.",
    );
  } catch (error) {
    console.error("DeepComplete failed to update workspace opt-out", error);
    void vscode.window.showErrorMessage(
      `DeepComplete could not update the workspace opt-out: ${readErrorMessage(error)}`,
    );
  }
}

async function toggleLanguageExclusion(menu: SettingsMenuContext, languageId: string): Promise<void> {
  const language = languageId.toLowerCase();
  const settings = menu.readSettings();
  const isDisabled = settings.disabledLanguages.includes(language);
  const disabledLanguages = isDisabled
    ? settings.disabledLanguages.filter((item) => item !== language)
    : [...settings.disabledLanguages, language];

  await updateConfiguration(
    "disabledLanguages",
    disabledLanguages,
    `${isDisabled ? "Enabled" : "Disabled"} DeepComplete completions for ${language}.`,
    menu.refreshStatusBar,
  );
}

async function testApiKey(menu: SettingsMenuContext): Promise<void> {
  let apiKey: string;
  try {
    apiKey = await readStoredApiKey(menu.secrets);
  } catch (error) {
    console.error("DeepComplete failed to read the stored API key", error);
    void vscode.window.showErrorMessage(`DeepComplete could not read the stored API key: ${readErrorMessage(error)}`);
    return;
  }

  if (!apiKey) {
    const selection = await vscode.window.showWarningMessage(
      "DeepComplete needs a DeepSeek API key before it can test the connection.",
      "Set API Key",
    );
    if (selection === "Set API Key") {
      await setApiKey(menu.secrets, menu.onApiKeyChanged);
    }
    return;
  }

  const settings = menu.readSettings();
  const startedAt = Date.now();

  try {
    const result = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: "DeepComplete: Testing API key...",
      },
      () =>
        requestFimCompletion({
          apiKey,
          baseUrl: settings.baseUrl,
          model: settings.model,
          prefix: "function multiply(a, b) {\n  return ",
          suffix: "\n}",
          maxTokens: 1,
          temperature: 0,
          timeoutMs: settings.timeoutMs,
          stopSequences: [],
          proxy: readHttpProxySettings(vscode.workspace.getConfiguration("http")),
        }),
    );
    menu.health.recordSuccess();
    if (result.usage) {
      void menu.usageTracker.record(settings.model, result.usage);
    }
    void vscode.window.showInformationMessage(
      `DeepComplete API key test succeeded with ${settings.model} in ${formatDuration(Date.now() - startedAt)}.`,
    );
  } catch (error) {
    menu.health.recordFailure(error);
    console.error("DeepComplete API key test failed", error);
    void vscode.window.showErrorMessage(`DeepComplete API key test failed: ${readErrorMessage(error)}`);
  }
}

async function showUsageDashboard(usageTracker: UsageTracker): Promise<void> {
  const selected = await vscode.window.showQuickPick(buildUsageMenuItems(usageTracker.getState()), {
    title: "DeepComplete Usage & Cost",
    placeHolder: "Local statistics only — costs are list-price estimates",
    matchOnDescription: false,
    matchOnDetail: false,
  });

  if (selected?.action !== "resetUsage") {
    return;
  }

  const confirmation = await vscode.window.showWarningMessage(
    "Reset local DeepComplete usage and cost counters?",
    { modal: true },
    "Reset Usage",
  );
  if (confirmation !== "Reset Usage") {
    return;
  }

  await usageTracker.reset();
  void vscode.window.showInformationMessage("DeepComplete usage counters reset.");
}

async function migrateLegacySettings(context: vscode.ExtensionContext): Promise<LegacyMigrationSummary> {
  const emptySummary: LegacyMigrationSummary = {
    migratedSettings: [],
    migratedApiKeySetting: false,
  };

  try {
    return await migrateLegacyConfiguration(
      context.secrets,
      createConfigurationAdapter(vscode.workspace.getConfiguration(legacyConfigurationSection)),
      createConfigurationAdapter(vscode.workspace.getConfiguration(configurationSection)),
    );
  } catch (error) {
    console.error("DeepComplete failed to migrate legacy settings", error);
    return emptySummary;
  }
}

function createConfigurationAdapter(configuration: vscode.WorkspaceConfiguration): GlobalConfigurationAdapter {
  return {
    getGlobalValue: (key) => configuration.inspect<unknown>(key)?.globalValue,
    setGlobalValue: (key, value) => configuration.update(key, value, vscode.ConfigurationTarget.Global),
    clearGlobalValue: (key) => configuration.update(key, undefined, vscode.ConfigurationTarget.Global),
  };
}

async function showPostActivationNotices(
  context: vscode.ExtensionContext,
  summary: LegacyMigrationSummary,
): Promise<void> {
  const ui: StartupNoticeUi = {
    showWarningMessage: (message, ...items) => vscode.window.showWarningMessage(message, ...items),
    showInformationMessage: (message) => vscode.window.showInformationMessage(message),
    executeCommand: (command) => vscode.commands.executeCommand(command),
  };

  await runStartupNotices({
    apiKeyReader: () => readStoredApiKey(context.secrets),
    ui,
    summary,
    logError: (message, error) => console.error(message, error),
  });
}

async function setApiKey(secrets: SecretStore, onApiKeyChanged: () => void): Promise<void> {
  const apiKey = await vscode.window.showInputBox({
    title: "DeepComplete: Set API Key",
    prompt: "Stored securely in VS Code SecretStorage. It is not written to settings.json.",
    placeHolder: "Enter your DeepSeek API key",
    password: true,
    ignoreFocusOut: true,
    validateInput: (value) => (normalizeApiKey(value).length === 0 ? "The API key cannot be empty." : undefined),
  });

  if (apiKey === undefined) {
    return;
  }

  try {
    await secrets.store(apiKeySecretKey, normalizeApiKey(apiKey));
    onApiKeyChanged();
    void vscode.window.showInformationMessage("DeepComplete API key saved in VS Code SecretStorage.");
  } catch (error) {
    console.error("DeepComplete failed to save the API key", error);
    void vscode.window.showErrorMessage(`DeepComplete could not save the API key: ${readErrorMessage(error)}`);
  }
}

async function clearApiKey(secrets: SecretStore, onApiKeyChanged: () => void): Promise<void> {
  const confirmation = await vscode.window.showWarningMessage(
    "Clear the DeepComplete API key from VS Code SecretStorage?",
    { modal: true },
    "Clear API Key",
  );
  if (confirmation !== "Clear API Key") {
    return;
  }

  try {
    await secrets.delete(apiKeySecretKey);
    onApiKeyChanged();
    void vscode.window.showInformationMessage("DeepComplete API key cleared from VS Code SecretStorage.");
  } catch (error) {
    console.error("DeepComplete failed to clear the API key", error);
    void vscode.window.showErrorMessage(`DeepComplete could not clear the API key: ${readErrorMessage(error)}`);
  }
}

function formatDuration(milliseconds: number): string {
  return milliseconds >= 1000 ? `${(milliseconds / 1000).toFixed(2)} s` : `${milliseconds} ms`;
}

function readErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
