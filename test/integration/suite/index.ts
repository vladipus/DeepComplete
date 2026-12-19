import assert from "node:assert/strict";
import * as vscode from "vscode";
import { CompletionHealth } from "../../../src/completionHealth";
import { DeepCompleteSettings, defaultSettings } from "../../../src/config";
import { isDocumentSensitive } from "../../../src/documentGuards";
import { FimCompletionOptions, FimRequestError } from "../../../src/fimClient";
import { DeepCompleteInlineCompletionProvider } from "../../../src/inlineCompletionProvider";
import { PauseController } from "../../../src/pauseController";
import { UsageTracker } from "../../../src/usageTracker";

interface TestCase {
  name: string;
  run: () => Promise<void>;
}

export async function run(): Promise<void> {
  const tests: TestCase[] = [
    { name: "extension activates and registers all commands", run: testActivation },
    { name: "activation migrates legacy settings from an uninstalled extension namespace", run: testLegacySettingsMigration },
    { name: "provider handles selectedCompletionInfo and normal completions", run: testSelectedCompletionInfo },
    { name: "manual mode suppresses automatic requests", run: testManualMode },
    { name: "excluded virtual documents never reach the requester", run: testVirtualDocumentExclusion },
    { name: "pause, workspace, and language guards suppress requests", run: testPauseAndLanguageGuards },
    { name: "document sensitivity guard flags excluded paths and binary-looking content", run: testDocumentSensitivity },
    { name: "provider records usage and backs off after an authentication failure", run: testHealthAndUsage },
  ];

  for (const testCase of tests) {
    const startedAt = Date.now();
    await testCase.run();
    console.log(`✔ ${testCase.name} (${Date.now() - startedAt} ms)`);
  }
}

async function testActivation(): Promise<void> {
  const extension = vscode.extensions.getExtension("vladius.deepcomplete");
  assert.ok(extension, "the extension should be loaded in the development host");

  await extension.activate();

  const commands = await vscode.commands.getCommands(true);
  for (const command of [
    "deepcomplete.triggerInlineCompletion",
    "deepcomplete.openSettings",
    "deepcomplete.openSettingsMenu",
    "deepcomplete.setApiKey",
    "deepcomplete.clearApiKey",
  ]) {
    assert.ok(commands.includes(command), `missing command: ${command}`);
  }
}

async function testLegacySettingsMigration(): Promise<void> {
  const current = vscode.workspace.getConfiguration("deepcomplete");

  assert.equal(current.inspect("model")?.globalValue, "deepseek-v4-pro");
  assert.equal(current.inspect("debounceMs")?.globalValue, 777);
  assert.equal(current.inspect("triggerMode")?.globalValue, "automatic");
}

async function testSelectedCompletionInfo(): Promise<void> {
  const document = await vscode.workspace.openTextDocument({
    language: "javascript",
    content: "console.",
  });
  const settings: DeepCompleteSettings = {
    ...defaultSettings,
    triggerMode: "manual",
    excludedGlobs: [],
  };
  const requests: FimCompletionOptions[] = [];
  const provider = new DeepCompleteInlineCompletionProvider({
    readSettings: () => settings,
    getApiKey: async () => "sk-test",
    requestCompletion: async (options) => {
      requests.push(options);
      return { text: '("hello")' };
    },
  });
  const tokenSource = new vscode.CancellationTokenSource();
  const selectedRange = new vscode.Range(new vscode.Position(0, 7), new vscode.Position(0, 8));

  try {
    const selectedItems = await provider.provideInlineCompletionItems(
      document,
      new vscode.Position(0, 8),
      {
        triggerKind: vscode.InlineCompletionTriggerKind.Invoke,
        selectedCompletionInfo: { range: selectedRange, text: ".log" },
      },
      tokenSource.token,
    );

    assert.ok(selectedItems && selectedItems.length === 1);
    const [selectedItem] = selectedItems;
    assert.ok(selectedItem.range);
    assert.equal(selectedItem.insertText, '.log("hello")');
    assert.equal(selectedItem.range.start.line, 0);
    assert.equal(selectedItem.range.start.character, 7);
    assert.equal(selectedItem.range.end.line, 0);
    assert.equal(selectedItem.range.end.character, 8);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].prefix, "console.log");
    assert.equal(requests[0].suffix, "");

    const normalItems = await provider.provideInlineCompletionItems(
      document,
      new vscode.Position(0, 8),
      { triggerKind: vscode.InlineCompletionTriggerKind.Invoke, selectedCompletionInfo: undefined },
      tokenSource.token,
    );

    assert.ok(normalItems && normalItems.length === 1);
    const [normalItem] = normalItems;
    assert.ok(normalItem.range);
    assert.equal(normalItem.insertText, '("hello")');
    assert.equal(normalItem.range.start.character, 8);
    assert.equal(normalItem.range.end.character, 8);
    assert.equal(requests.length, 2);
    assert.equal(requests[1].prefix, "console.");
  } finally {
    tokenSource.dispose();
  }
}

async function testManualMode(): Promise<void> {
  const document = await vscode.workspace.openTextDocument({
    language: "javascript",
    content: "const answer = ",
  });
  let requestCount = 0;
  const provider = new DeepCompleteInlineCompletionProvider({
    readSettings: () => ({
      ...defaultSettings,
      triggerMode: "manual",
      excludedGlobs: [],
    }),
    getApiKey: async () => "sk-test",
    requestCompletion: async () => {
      requestCount += 1;
      return { text: "42;" };
    },
  });
  const tokenSource = new vscode.CancellationTokenSource();

  try {
    const items = await provider.provideInlineCompletionItems(
      document,
      new vscode.Position(0, 15),
      { triggerKind: vscode.InlineCompletionTriggerKind.Automatic, selectedCompletionInfo: undefined },
      tokenSource.token,
    );

    assert.equal(items, undefined);
    assert.equal(requestCount, 0);
  } finally {
    tokenSource.dispose();
  }
}

async function testVirtualDocumentExclusion(): Promise<void> {
  const scheme = "deepseek-fim-test";
  const virtualUri = vscode.Uri.parse(`${scheme}:/workspace/.env`);
  const contentProvider = vscode.workspace.registerTextDocumentContentProvider(scheme, {
    provideTextDocumentContent: () => "API_TOKEN=not-for-transmission\n",
  });
  let requestCount = 0;

  try {
    const document = await vscode.workspace.openTextDocument(virtualUri);
    assert.ok(
      vscode.languages.match({ pattern: "**" }, document) > 0,
      "the broad document selector should match virtual workspace documents",
    );

    const provider = new DeepCompleteInlineCompletionProvider({
      readSettings: () => ({
        ...defaultSettings,
        triggerMode: "automatic",
        debounceMs: 0,
        disabledLanguages: [],
      }),
      getApiKey: async () => "sk-test",
      requestCompletion: async () => {
        requestCount += 1;
        return { text: "should-not-be-returned" };
      },
    });
    const tokenSource = new vscode.CancellationTokenSource();

    try {
      const items = await provider.provideInlineCompletionItems(
        document,
        new vscode.Position(0, 0),
        { triggerKind: vscode.InlineCompletionTriggerKind.Automatic, selectedCompletionInfo: undefined },
        tokenSource.token,
      );

      assert.equal(items, undefined);
      assert.equal(requestCount, 0);

      const allowedProvider = new DeepCompleteInlineCompletionProvider({
        readSettings: () => ({
          ...defaultSettings,
          triggerMode: "automatic",
          debounceMs: 0,
          disabledLanguages: [],
        }),
        getApiKey: async () => "sk-test",
        isSensitiveOverride: (uri) => uri.toString() === virtualUri.toString(),
        requestCompletion: async () => {
          requestCount += 1;
          return { text: "allowed;" };
        },
      });
      const allowedItems = await allowedProvider.provideInlineCompletionItems(
        document,
        new vscode.Position(0, 0),
        { triggerKind: vscode.InlineCompletionTriggerKind.Automatic, selectedCompletionInfo: undefined },
        tokenSource.token,
      );

      assert.ok(allowedItems && allowedItems.length === 1);
      assert.equal(allowedItems[0].insertText, "allowed;");
      assert.equal(requestCount, 1);
    } finally {
      tokenSource.dispose();
    }
  } finally {
    contentProvider.dispose();
  }
}

async function testPauseAndLanguageGuards(): Promise<void> {
  const javascriptDocument = await vscode.workspace.openTextDocument({
    language: "javascript",
    content: "const answer = ",
  });
  const markdownDocument = await vscode.workspace.openTextDocument({
    language: "markdown",
    content: "# Heading",
  });
  const pause = new PauseController();
  let requestCount = 0;
  let disableInWorkspace = false;
  const provider = new DeepCompleteInlineCompletionProvider({
    readSettings: () => ({
      ...defaultSettings,
      triggerMode: "automatic",
      debounceMs: 0,
      excludedGlobs: [],
      disableInWorkspace,
    }),
    getApiKey: async () => "sk-test",
    pause,
    requestCompletion: async () => {
      requestCount += 1;
      return { text: "42;" };
    },
  });
  const tokenSource = new vscode.CancellationTokenSource();

  try {
    const markdownItems = await provider.provideInlineCompletionItems(
      markdownDocument,
      new vscode.Position(0, 9),
      { triggerKind: vscode.InlineCompletionTriggerKind.Invoke, selectedCompletionInfo: undefined },
      tokenSource.token,
    );
    assert.equal(markdownItems, undefined);
    assert.equal(requestCount, 0);

    pause.pauseFor(60_000);
    const pausedItems = await provider.provideInlineCompletionItems(
      javascriptDocument,
      new vscode.Position(0, 15),
      { triggerKind: vscode.InlineCompletionTriggerKind.Invoke, selectedCompletionInfo: undefined },
      tokenSource.token,
    );
    assert.equal(pausedItems, undefined);
    assert.equal(requestCount, 0);

    pause.resume();
    disableInWorkspace = true;
    const workspaceDisabledItems = await provider.provideInlineCompletionItems(
      javascriptDocument,
      new vscode.Position(0, 15),
      { triggerKind: vscode.InlineCompletionTriggerKind.Invoke, selectedCompletionInfo: undefined },
      tokenSource.token,
    );
    assert.equal(workspaceDisabledItems, undefined);
    assert.equal(requestCount, 0);

    disableInWorkspace = false;
    const resumedItems = await provider.provideInlineCompletionItems(
      javascriptDocument,
      new vscode.Position(0, 15),
      { triggerKind: vscode.InlineCompletionTriggerKind.Invoke, selectedCompletionInfo: undefined },
      tokenSource.token,
    );
    assert.ok(resumedItems && resumedItems.length === 1);
    assert.equal(resumedItems[0].insertText, "42;");
    assert.equal(requestCount, 1);

    const binaryDocument = await vscode.workspace.openTextDocument({
      language: "javascript",
      content: "\ufffd".repeat(40),
    });
    const binaryItems = await provider.provideInlineCompletionItems(
      binaryDocument,
      new vscode.Position(0, 0),
      { triggerKind: vscode.InlineCompletionTriggerKind.Invoke, selectedCompletionInfo: undefined },
      tokenSource.token,
    );
    assert.equal(binaryItems, undefined);
    assert.equal(requestCount, 1);

    const overrideProvider = new DeepCompleteInlineCompletionProvider({
      readSettings: () => ({
        ...defaultSettings,
        triggerMode: "automatic",
        debounceMs: 0,
        excludedGlobs: [],
      }),
      getApiKey: async () => "sk-test",
      isSensitiveOverride: () => true,
      requestCompletion: async () => {
        requestCount += 1;
        return { text: "allowed-binary;" };
      },
    });
    const overrideItems = await overrideProvider.provideInlineCompletionItems(
      binaryDocument,
      new vscode.Position(0, 0),
      { triggerKind: vscode.InlineCompletionTriggerKind.Automatic, selectedCompletionInfo: undefined },
      tokenSource.token,
    );
    assert.ok(overrideItems && overrideItems.length === 1);
    assert.equal(overrideItems[0].insertText, "allowed-binary;");
    assert.equal(requestCount, 2);
  } finally {
    pause.dispose();
    tokenSource.dispose();
  }
}

async function testHealthAndUsage(): Promise<void> {
  const document = await vscode.workspace.openTextDocument({
    language: "javascript",
    content: "const answer = ",
  });
  const persisted = new Map<string, unknown>();
  const usageTracker = new UsageTracker({
    get<T>(key: string): T | undefined {
      return persisted.get(key) as T | undefined;
    },
    async update(key: string, value: unknown): Promise<void> {
      persisted.set(key, value);
    },
  });
  const health = new CompletionHealth();
  let requestCount = 0;
  const provider = new DeepCompleteInlineCompletionProvider({
    readSettings: () => ({
      ...defaultSettings,
      triggerMode: "automatic",
      debounceMs: 0,
      excludedGlobs: [],
    }),
    getApiKey: async () => "sk-test",
    usageTracker,
    health,
    requestCompletion: async () => {
      requestCount += 1;
      if (requestCount === 1) {
        throw new FimRequestError("Unauthorized", { status: 401 });
      }
      return {
        text: "42;",
        usage: {
          promptTokens: 1000,
          completionTokens: 20,
          totalTokens: 1020,
          cacheHitTokens: 900,
          cacheMissTokens: 100,
        },
      };
    },
  });
  const tokenSource = new vscode.CancellationTokenSource();

  try {
    const first = await provider.provideInlineCompletionItems(
      document,
      new vscode.Position(0, 15),
      { triggerKind: vscode.InlineCompletionTriggerKind.Automatic, selectedCompletionInfo: undefined },
      tokenSource.token,
    );
    assert.equal(first, undefined);
    assert.equal(requestCount, 1);
    assert.equal(health.currentFailure?.kind, "auth");

    const skipped = await provider.provideInlineCompletionItems(
      document,
      new vscode.Position(0, 15),
      { triggerKind: vscode.InlineCompletionTriggerKind.Automatic, selectedCompletionInfo: undefined },
      tokenSource.token,
    );
    assert.equal(skipped, undefined);
    assert.equal(requestCount, 1);

    const manual = await provider.provideInlineCompletionItems(
      document,
      new vscode.Position(0, 15),
      { triggerKind: vscode.InlineCompletionTriggerKind.Invoke, selectedCompletionInfo: undefined },
      tokenSource.token,
    );
    assert.ok(manual && manual.length === 1);
    assert.equal(manual[0].insertText, "42;");
    assert.equal(requestCount, 2);
    assert.equal(health.currentFailure, undefined);

    const totals = usageTracker.getState().models["deepseek-flash"];
    assert.ok(totals);
    assert.equal(totals.requests, 1);
    assert.equal(totals.promptTokens, 1000);
    assert.equal(totals.completionTokens, 20);
    assert.equal(totals.cacheHitTokens, 900);
  } finally {
    tokenSource.dispose();
  }
}

async function testDocumentSensitivity(): Promise<void> {
  const normalDocument = await vscode.workspace.openTextDocument({
    language: "javascript",
    content: "const answer = 42;\n",
  });
  const binaryDocument = await vscode.workspace.openTextDocument({
    language: "javascript",
    content: "\ufffd".repeat(40),
  });
  const scheme = "deepcomplete-guard-test";
  const contentProvider = vscode.workspace.registerTextDocumentContentProvider(scheme, {
    provideTextDocumentContent: () => "print('hello')\n",
  });

  try {
    assert.equal(isDocumentSensitive(normalDocument, []), false);
    assert.equal(isDocumentSensitive(binaryDocument, []), true);

    const excludedDocument = await vscode.workspace.openTextDocument(
      vscode.Uri.parse(`${scheme}:/workspace/login.ts`),
    );
    assert.equal(isDocumentSensitive(excludedDocument, ["**/*login*"]), true);
    assert.equal(isDocumentSensitive(excludedDocument, []), false);
  } finally {
    contentProvider.dispose();
  }
}
