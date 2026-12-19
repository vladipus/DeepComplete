import { normalizeApiKey } from "./apiKeyStorage";
import { LegacyMigrationSummary } from "./legacyMigration";

export const missingApiKeyMessage =
  "DeepComplete needs a DeepSeek API key before it can provide completions.";
export const setApiKeyAction = "Set API Key";
export const migrationMessage = "DeepComplete migrated your previous DeepSeek FIM Autocomplete settings.";

export interface StartupNoticeUi {
  showWarningMessage(message: string, ...items: string[]): PromiseLike<string | undefined>;
  showInformationMessage(message: string): PromiseLike<string | undefined>;
  executeCommand(command: string, ...args: unknown[]): PromiseLike<unknown>;
}

export interface StartupNoticeOptions {
  apiKeyReader: () => PromiseLike<string | undefined>;
  ui: StartupNoticeUi;
  summary: LegacyMigrationSummary;
  logError?: (message: string, error: unknown) => void;
}

export type StartupNoticeOutcome =
  | "missing-key-warning"
  | "key-prompt-opened"
  | "migration-info"
  | "none";

export async function runStartupNotices(options: StartupNoticeOptions): Promise<StartupNoticeOutcome> {
  let hasApiKey = false;
  try {
    hasApiKey = normalizeApiKey(await options.apiKeyReader()).length > 0;
  } catch (error) {
    (options.logError ?? console.error)("DeepComplete failed to read the stored API key", error);
  }

  if (!hasApiKey) {
    const selection = await options.ui.showWarningMessage(missingApiKeyMessage, setApiKeyAction);
    if (selection === setApiKeyAction) {
      await options.ui.executeCommand("deepcomplete.setApiKey");
      return "key-prompt-opened";
    }
    return "missing-key-warning";
  }

  if (options.summary.migratedApiKeySetting || options.summary.migratedSettings.length > 0) {
    await options.ui.showInformationMessage(migrationMessage);
    return "migration-info";
  }

  return "none";
}
