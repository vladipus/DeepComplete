import fs from "node:fs";
import path from "node:path";
import { runTests } from "@vscode/test-electron";

async function main(): Promise<void> {
  const extensionDevelopmentPath = path.resolve(__dirname, "../../..");
  const extensionTestsPath = path.resolve(__dirname, "./suite/index.js");
  const vscodeExecutablePath = process.env.VSCODE_EXECUTABLE_PATH;
  const version = process.env.VSCODE_TEST_VERSION ?? "1.85.0";
  const testUserDataPath = path.join(extensionDevelopmentPath, ".vscode-test", "user-data", "User");

  fs.mkdirSync(testUserDataPath, { recursive: true });
  fs.writeFileSync(
    path.join(testUserDataPath, "settings.json"),
    JSON.stringify(
      {
        "deepseekFimAutocomplete.model": "deepseek-v4-pro",
        "deepseekFimAutocomplete.debounceMs": 777,
        "deepseekFimAutocomplete.triggerMode": "automatic",
      },
      null,
      2,
    ),
  );

  await runTests({
    extensionDevelopmentPath,
    extensionTestsPath,
    ...(vscodeExecutablePath ? { vscodeExecutablePath } : { version }),
    launchArgs: ["--disable-extensions", "--disable-gpu", "--skip-welcome", "--skip-release-notes"],
    enableWorkspaceTrust: false,
    // Electron-based terminals export this, which makes VS Code start as Node instead of the editor.
    extensionTestsEnv: { ELECTRON_RUN_AS_NODE: undefined },
  });
}

main().catch((error: unknown) => {
  console.error("Extension host tests failed", error);
  process.exit(1);
});
