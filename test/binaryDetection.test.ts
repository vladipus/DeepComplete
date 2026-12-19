import assert from "node:assert/strict";
import test from "node:test";
import { looksLikeBinaryText } from "../src/binaryDetection";

test("ordinary source and Unicode text is not classified as binary", () => {
  assert.equal(looksLikeBinaryText(""), false);
  assert.equal(looksLikeBinaryText("const answer = 42;\r\n\tconsole.log(`value: ${answer}`);\n"), false);
  assert.equal(looksLikeBinaryText("Привет, мир — 你好 — résumé — 🚀\n"), false);
});

test("NUL bytes classify text as binary immediately", () => {
  assert.equal(looksLikeBinaryText("\u0000"), true);
  assert.equal(looksLikeBinaryText("\u0089PNG\r\n\u001a\n\u0000IHDR"), true);
});

test("dense control characters classify text as binary", () => {
  assert.equal(looksLikeBinaryText("\u0001\u0002\u0003\u0004".repeat(8)), true);
  assert.equal(looksLikeBinaryText("\u0085".repeat(40)), true);
});

test("a few isolated control characters do not classify long text as binary", () => {
  assert.equal(looksLikeBinaryText(`const value = 1;${"\u0007"}${"a".repeat(200)}`), false);
});

test("excessive Unicode replacement characters classify text as binary", () => {
  assert.equal(looksLikeBinaryText("\ufffd".repeat(20)), true);
  assert.equal(looksLikeBinaryText(`hello ${"\ufffd".repeat(4)} ${"a".repeat(100)}`), true);
  assert.equal(looksLikeBinaryText(`hello ${"\ufffd".repeat(2)} ${"a".repeat(100)}`), false);
});
