import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

interface BrandManifest {
  name: string;
  displayName: string;
  publisher: string;
  version: string;
  activationEvents: string[];
  contributes: {
    commands: Array<{ command: string; category: string }>;
    configuration: { title: string; properties: Record<string, unknown> };
  };
}

const projectRoot = path.resolve(__dirname, "../..");
const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8")) as BrandManifest;

test("package manifest uses the DeepComplete identity", () => {
  assert.equal(manifest.name, "deepcomplete");
  assert.equal(manifest.displayName, "DeepComplete");
  assert.equal(manifest.publisher, "vladius");
  assert.equal(manifest.version, "0.8.3");
  assert.equal(manifest.contributes.configuration.title, "DeepComplete");
});

test("all contributed commands, activation events, and settings use the deepcomplete namespace", () => {
  const commandIds = manifest.contributes.commands.map((command) => command.command);
  assert.ok(commandIds.length >= 5);
  assert.ok(commandIds.every((command) => command.startsWith("deepcomplete.")));
  assert.ok(manifest.contributes.commands.every((command) => command.category === "DeepComplete"));

  for (const command of commandIds) {
    assert.ok(manifest.activationEvents.includes(`onCommand:${command}`), `missing activation event for ${command}`);
  }
  assert.ok(
    Object.keys(manifest.contributes.configuration.properties).every((key) => key.startsWith("deepcomplete.")),
  );
});

test("README heading uses the DeepComplete brand", () => {
  const readme = fs.readFileSync(path.join(projectRoot, "README.md"), "utf8");
  assert.match(readme, /^# DeepComplete\r?\n/);
  assert.ok(readme.includes("deepcomplete-0.8.3.vsix"));
});
