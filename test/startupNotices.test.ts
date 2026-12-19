import assert from "node:assert/strict";
import test from "node:test";
import {
  missingApiKeyMessage,
  migrationMessage,
  runStartupNotices,
  setApiKeyAction,
  StartupNoticeUi,
} from "../src/startupNotices";

class FakeNoticeUi implements StartupNoticeUi {
  public readonly warnings: Array<{ message: string; items: string[] }> = [];
  public readonly information: string[] = [];
  public readonly commands: string[] = [];
  public warningSelection: string | undefined;

  public async showWarningMessage(message: string, ...items: string[]): Promise<string | undefined> {
    this.warnings.push({ message, items });
    return this.warningSelection;
  }

  public async showInformationMessage(message: string): Promise<string | undefined> {
    this.information.push(message);
    return undefined;
  }

  public async executeCommand(command: string): Promise<unknown> {
    this.commands.push(command);
    return undefined;
  }
}

const emptySummary = { migratedSettings: [], migratedApiKeySetting: false };

test("startup notice opens the key prompt when the Set API Key button is chosen", async () => {
  const ui = new FakeNoticeUi();
  ui.warningSelection = setApiKeyAction;

  const outcome = await runStartupNotices({
    apiKeyReader: async () => undefined,
    ui,
    summary: emptySummary,
  });

  assert.equal(outcome, "key-prompt-opened");
  assert.deepEqual(ui.warnings, [{ message: missingApiKeyMessage, items: [setApiKeyAction] }]);
  assert.deepEqual(ui.commands, ["deepcomplete.setApiKey"]);
  assert.deepEqual(ui.information, []);
});

test("startup notice does not open the key prompt when the warning is dismissed", async () => {
  const ui = new FakeNoticeUi();

  const outcome = await runStartupNotices({
    apiKeyReader: async () => "   ",
    ui,
    summary: emptySummary,
  });

  assert.equal(outcome, "missing-key-warning");
  assert.equal(ui.warnings.length, 1);
  assert.deepEqual(ui.commands, []);
});

test("startup notice shows only the missing-key warning when migration and missing key coincide", async () => {
  const ui = new FakeNoticeUi();
  ui.warningSelection = setApiKeyAction;

  const outcome = await runStartupNotices({
    apiKeyReader: async () => undefined,
    ui,
    summary: { migratedSettings: ["model"], migratedApiKeySetting: false },
  });

  assert.equal(outcome, "key-prompt-opened");
  assert.equal(ui.warnings.length, 1);
  assert.deepEqual(ui.information, []);
});

test("startup notice reports a migration only when an API key already exists", async () => {
  const ui = new FakeNoticeUi();

  const outcome = await runStartupNotices({
    apiKeyReader: async () => "sk-existing",
    ui,
    summary: { migratedSettings: ["model"], migratedApiKeySetting: false },
  });

  assert.equal(outcome, "migration-info");
  assert.deepEqual(ui.warnings, []);
  assert.deepEqual(ui.information, [migrationMessage]);
  assert.deepEqual(ui.commands, []);
});

test("startup notice shows nothing when a key exists and nothing was migrated", async () => {
  const ui = new FakeNoticeUi();

  const outcome = await runStartupNotices({
    apiKeyReader: async () => "sk-existing",
    ui,
    summary: emptySummary,
  });

  assert.equal(outcome, "none");
  assert.deepEqual(ui.warnings, []);
  assert.deepEqual(ui.information, []);
  assert.deepEqual(ui.commands, []);
});

test("startup notice logs a key-read error and still warns that the key is missing", async () => {
  const ui = new FakeNoticeUi();
  const errors: Array<{ message: string; error: unknown }> = [];

  const outcome = await runStartupNotices({
    apiKeyReader: async () => {
      throw new Error("secret store unavailable");
    },
    ui,
    summary: emptySummary,
    logError: (message, error) => errors.push({ message, error }),
  });

  assert.equal(outcome, "missing-key-warning");
  assert.equal(errors.length, 1);
  assert.equal(ui.warnings.length, 1);
});
