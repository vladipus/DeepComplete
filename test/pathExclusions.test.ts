import assert from "node:assert/strict";
import test from "node:test";
import { defaultExcludedGlobs } from "../src/config";
import { isPathExcluded } from "../src/pathExclusions";

test("default exclusions catch common secret files at any depth", () => {
  for (const filePath of [
    ".env",
    "project/.env",
    "project/.env.local",
    "certs/server.pem",
    "certs/server.PEM",
    "keys/private.key",
    "certs/bundle.p12",
    "ssh/id_rsa",
    "ssh/id_ed25519",
    ".npmrc",
    "home/.netrc",
    "home/.aws/credentials",
  ]) {
    assert.equal(isPathExcluded(filePath, defaultExcludedGlobs), true, filePath);
  }
});

test("default exclusions do not block ordinary source files", () => {
  for (const filePath of ["src/index.ts", "src/environment.ts", "src/credentials.ts", "README.md"]) {
    assert.equal(isPathExcluded(filePath, defaultExcludedGlobs), false, filePath);
  }
});

test("exclusions normalize Windows separators and leading relative markers", () => {
  assert.equal(isPathExcluded("C:\\repo\\.aws\\credentials", ["**/.aws/credentials"]), true);
  assert.equal(isPathExcluded("./src/private.secret", ["**/*.secret"]), true);
  assert.equal(isPathExcluded("/home/user/private.secret", ["**/*.secret"]), true);
});

test("exclusions support single-segment wildcards and character classes", () => {
  assert.equal(isPathExcluded("src/file-3.txt", ["**/file-[0-9].txt"]), true);
  assert.equal(isPathExcluded("src/file-x.txt", ["**/file-[0-9].txt"]), false);
  assert.equal(isPathExcluded("src/a/b.txt", ["src/*.txt"]), false);
  assert.equal(isPathExcluded("src/abc.txt", ["src/???.txt"]), true);
});

test("exclusions ignore blank patterns and tolerate malformed patterns", () => {
  assert.equal(isPathExcluded("src/index.ts", ["", "   "]), false);
  assert.equal(isPathExcluded("[unterminated", ["[unterminated"]), true);
});
