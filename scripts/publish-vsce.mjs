#!/usr/bin/env node
import dotenv from "dotenv";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "..");
const require = createRequire(import.meta.url);
const args = process.argv.slice(2);

dotenv.config({ path: path.join(projectRoot, ".env"), quiet: true });

process.exit(main());

function main() {
  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
    return 0;
  }

  const dryRun = args.includes("--dry-run");
  const vsceArgs = args.filter((arg) => arg !== "--dry-run");
  const packageJson = readPackageJson();
  const token = readRequiredEnv("VSCE_PERSONAL_ACCESS_TOKEN", "VSCE_PAT");
  const publisher = readRequiredEnv("VSCE_PUBLISHER");

  if (!packageJson.publisher) {
    fail("package.json must include a publisher before publishing to the VS Code Marketplace.");
  }

  if (publisher !== packageJson.publisher) {
    fail(`VSCE_PUBLISHER (${publisher}) must match package.json publisher (${packageJson.publisher}).`);
  }

  if (dryRun) {
    if (vsceArgs.length > 0) {
      fail("--dry-run packages the current extension and cannot be combined with vsce publish arguments.");
    }

    return runDryRun(packageJson);
  }

  return runVsce(["publish", "--no-dependencies", ...vsceArgs], { VSCE_PAT: token });
}

function runDryRun(packageJson) {
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "deepseek-fim-vsce-"));
  const vsixPath = path.join(temporaryDirectory, `${packageJson.publisher}.${packageJson.name}-${packageJson.version}.vsix`);

  try {
    const status = runVsce(["package", "--no-dependencies", "--out", vsixPath]);
    if (status !== 0) {
      return status;
    }

    console.log("VSCE publish dry run passed: the extension compiled and packaged successfully.");
    console.log(`Extension: ${packageJson.publisher}.${packageJson.name}@${packageJson.version}`);
    console.log("Nothing was published; Marketplace authentication and version availability were not checked.");
    console.log("Token: loaded from .env/environment and kept hidden");
    return 0;
  } finally {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  }
}

function runVsce(vsceArgs, extraEnvironment = {}) {
  const vsceCli = resolveVsceCli();
  const result = spawnSync(process.execPath, [vsceCli, ...vsceArgs], {
    cwd: projectRoot,
    stdio: "inherit",
    env: {
      ...process.env,
      ...extraEnvironment,
    },
  });

  if (result.error) {
    console.error(`VSCE command failed to start: ${result.error.message}`);
    return 1;
  }

  return result.status ?? 1;
}

function resolveVsceCli() {
  try {
    const packageJsonPath = require.resolve("@vscode/vsce/package.json");
    const vscePackageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
    const bin = typeof vscePackageJson.bin === "string" ? vscePackageJson.bin : vscePackageJson.bin?.vsce;

    if (typeof bin !== "string") {
      throw new Error("The @vscode/vsce package does not expose a vsce binary.");
    }

    return path.resolve(path.dirname(packageJsonPath), bin);
  } catch (error) {
    console.error(
      `VSCE publish failed: could not load the local @vscode/vsce CLI. Run pnpm install first. (${error instanceof Error ? error.message : String(error)})`,
    );
    process.exit(1);
  }
}

function printHelp() {
  console.log(`Usage: pnpm run publish:vsce -- [vsce publish args]

Loads .env with dotenv, validates VSCE_PUBLISHER against package.json, maps VSCE_PERSONAL_ACCESS_TOKEN to VSCE_PAT, then runs the pinned local vsce CLI:
  vsce publish --no-dependencies

Required .env keys:
  VSCE_PERSONAL_ACCESS_TOKEN=your-marketplace-token
  VSCE_PUBLISHER=your-publisher-name

Examples:
  pnpm run publish:vsce:dry
  pnpm run publish:vsce
  pnpm run publish:vsce -- patch
  pnpm run publish:vsce -- --pre-release

The dry run compiles and packages the extension into a temporary VSIX without publishing it.
`);
}

function readPackageJson() {
  return JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));
}

function readRequiredEnv(...names) {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) {
      return value;
    }
  }

  fail(`Missing required environment variable: ${names.join(" or ")}`);
}

function fail(message) {
  console.error(`VSCE publish failed: ${message}`);
  process.exit(1);
}
