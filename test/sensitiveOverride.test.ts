import assert from "node:assert/strict";
import test from "node:test";
import { SensitiveOverrideStore } from "../src/sensitiveOverride";

test("sensitive overrides are scoped to an individual open document", () => {
  const overrides = new SensitiveOverrideStore();

  assert.equal(overrides.isAllowed("file:///workspace/login.ts"), false);
  overrides.allow("file:///workspace/login.ts");
  assert.equal(overrides.isAllowed("file:///workspace/login.ts"), true);
  assert.equal(overrides.isAllowed("file:///workspace/other.ts"), false);
});

test("revoking or clearing a sensitive override restores protection", () => {
  const overrides = new SensitiveOverrideStore();
  overrides.allow("file:///one.ts");
  overrides.allow("file:///two.ts");

  assert.equal(overrides.revoke("file:///one.ts"), true);
  assert.equal(overrides.revoke("file:///one.ts"), false);
  assert.equal(overrides.isAllowed("file:///one.ts"), false);
  assert.equal(overrides.isAllowed("file:///two.ts"), true);

  overrides.clear();
  assert.equal(overrides.isAllowed("file:///two.ts"), false);
});
