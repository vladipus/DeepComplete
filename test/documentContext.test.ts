import assert from "node:assert/strict";
import test from "node:test";
import { selectFimContext, TextWindowSource } from "../src/documentContext";

test("selectFimContext returns text before and after the cursor", () => {
  const context = selectFimContext("const value = answer;", 12, 100, 100);

  assert.deepEqual(context, {
    prefix: "const value ",
    suffix: "= answer;",
  });
});

test("selectFimContext limits prefix and suffix by character count", () => {
  const context = selectFimContext("0123456789", 5, 2, 3);

  assert.deepEqual(context, {
    prefix: "34",
    suffix: "567",
  });
});

test("selectFimContext rejects cursor offsets outside the document", () => {
  assert.throws(() => selectFimContext("abc", 4, 10, 10), /outside the document/);
  assert.throws(() => selectFimContext("abc", -1, 10, 10), /outside the document/);
});

test("selectFimContext replaces a selected completion before building the FIM prompt", () => {
  const context = selectFimContext("console. result", 8, 100, 100, {
    startOffset: 7,
    endOffset: 8,
    text: ".log",
  });

  assert.deepEqual(context, {
    prefix: "console.log",
    suffix: " result",
  });
});

test("selectFimContext includes selected text within the prefix budget", () => {
  const context = selectFimContext("console. result", 8, 6, 100, {
    startOffset: 7,
    endOffset: 8,
    text: ".log",
  });

  assert.deepEqual(context, {
    prefix: "le.log",
    suffix: " result",
  });
});

test("selectFimContext rejects a selected range outside the document", () => {
  assert.throws(
    () => selectFimContext("abc", 2, 10, 10, { startOffset: 2, endOffset: 4, text: "x" }),
    /selected completion range/i,
  );
  assert.throws(
    () => selectFimContext("abc", 2, 10, 10, { startOffset: 2, endOffset: 1, text: "x" }),
    /selected completion range/i,
  );
});

test("selectFimContext only reads the bounded windows from its text source", () => {
  const text = "0123456789abcdefghij";
  const calls: Array<[number, number]> = [];
  const source: TextWindowSource = {
    length: text.length,
    slice(start: number, end: number): string {
      calls.push([start, end]);
      return text.slice(start, end);
    },
  };

  const context = selectFimContext(source, 10, 3, 4);

  assert.deepEqual(context, { prefix: "789", suffix: "abcd" });
  assert.deepEqual(calls, [
    [7, 10],
    [10, 14],
  ]);
});

test("selectFimContext only reads the windows needed around a selected completion", () => {
  const text = "0123456789abcdefghij";
  const calls: Array<[number, number]> = [];
  const source: TextWindowSource = {
    length: text.length,
    slice(start: number, end: number): string {
      calls.push([start, end]);
      return text.slice(start, end);
    },
  };

  const context = selectFimContext(source, 10, 5, 3, {
    startOffset: 8,
    endOffset: 10,
    text: "XYZ",
  });

  assert.deepEqual(context, { prefix: "67XYZ", suffix: "abc" });
  assert.deepEqual(calls, [
    [6, 8],
    [10, 13],
  ]);
});
