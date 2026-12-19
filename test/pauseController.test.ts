import assert from "node:assert/strict";
import test from "node:test";
import { PauseController } from "../src/pauseController";

test("PauseController pauses until a deadline and resumes manually", () => {
  let now = 10_000;
  const pause = new PauseController(() => now);
  const events: boolean[] = [];
  const unsubscribe = pause.onDidChange(() => events.push(pause.isPaused));

  pause.pauseFor(15 * 60 * 1000);

  assert.equal(pause.isPaused, true);
  assert.equal(pause.pauseUntil, 910_000);
  assert.equal(pause.isPaused, true);

  now = 910_000;
  assert.equal(pause.isPaused, false);
  pause.resume();
  unsubscribe();
  pause.dispose();

  assert.deepEqual(events, [true, false]);
});

test("PauseController notifies listeners when a pause expires", async () => {
  const pause = new PauseController();
  const events: boolean[] = [];
  pause.onDidChange(() => events.push(pause.isPaused));

  pause.pauseFor(20);
  assert.equal(pause.isPaused, true);

  await new Promise((resolve) => setTimeout(resolve, 45));

  assert.equal(pause.isPaused, false);
  assert.equal(pause.pauseUntil, undefined);
  assert.deepEqual(events, [true, false]);
  pause.dispose();
});
