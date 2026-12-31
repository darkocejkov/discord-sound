import { test } from "node:test";
import assert from "node:assert/strict";
import { callable } from "../src/api.ts";
import { isPopoutComponent, PopoutHost } from "../src/popout.ts";
import { popoutFixture } from "./fixtures.ts";

test("desktop window opens once, focuses, pins, and removes only its own styles", () => {
  const fixture = popoutFixture();
  const reports: string[] = [];
  const host = new PopoutHost(
    fixture.webpack,
    fixture.main.window.document,
    ".fixture { color: red; }",
    (code) => reports.push(code),
  );
  try {
    host.open(() => null, true);
    assert.equal(host.getSnapshot().phase, "open");
    assert.equal(host.getSnapshot().pinned, true);
    host.open(() => null, true);
    assert.equal(fixture.openCalls, 1);
    assert.equal(fixture.focusCalls, 1);
    assert.equal(host.setPinned(false), true);
    assert.equal(host.getSnapshot().pinned, false);
    host.attachDocument(fixture.child.window.document);
    host.attachDocument(fixture.child.window.document);
    assert.equal(
      fixture.child.window.document.querySelectorAll("[data-sound-recon]")
        .length,
      1,
    );
    assert.throws(() => host.attachDocument(fixture.main.window.document));
    host.close();
    assert.equal(fixture.closeCalls, 1);
    assert.equal(fixture.target.closed, true);
    assert.equal(fixture.store.listeners.size, 0);
    assert.equal(fixture.child.window.document.querySelector("style"), null);
    assert.deepEqual(reports, []);
  } finally {
    host.reset();
    fixture.dispose();
  }
});

test("startup document unload never dispatches a popout close", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const fixture = popoutFixture();
  const host = new PopoutHost(
    fixture.webpack,
    fixture.main.window.document,
    "",
    () => {},
  );
  try {
    host.open(() => null, false);
    for (const event of ["beforeunload", "pagehide"]) {
      fixture.events.dispatchEvent(new Event(event));
      await Promise.resolve();
      context.mock.timers.tick(0);
      assert.equal(host.getSnapshot().phase, "open");
      assert.equal(fixture.closeCalls, 0);
      assert.equal(fixture.target.closed, false);
    }
    assert.match(
      JSON.stringify(host.diagnostics()),
      /"event":"unload-ignored-window-open"/,
    );
    assert.doesNotMatch(JSON.stringify(host.diagnostics()), /"event":"close:/);
  } finally {
    host.reset();
    fixture.dispose();
  }
});

test("confirmed native close allows reopening without dispatching another close", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const fixture = popoutFixture();
  const host = new PopoutHost(
    fixture.webpack,
    fixture.main.window.document,
    "",
    () => {},
  );
  try {
    host.open(() => null, false);
    fixture.target.closed = true;
    fixture.events.dispatchEvent(new Event("beforeunload"));
    await Promise.resolve();
    context.mock.timers.tick(0);
    assert.equal(host.getSnapshot().phase, "closed");
    assert.equal(fixture.closeCalls, 0);
    host.open(() => null, false);
    assert.equal(fixture.openCalls, 2);
    fixture.dropWindow();
    assert.equal(host.getSnapshot().phase, "closed");
    assert.equal(fixture.store.listeners.size, 0);
  } finally {
    host.reset();
    fixture.dispose();
  }
});

test("pending unload checks cannot close a reopened widget", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const fixture = popoutFixture();
  const host = new PopoutHost(
    fixture.webpack,
    fixture.main.window.document,
    "",
    () => {},
  );
  try {
    host.open(() => null, false);
    fixture.events.dispatchEvent(new Event("beforeunload"));
    host.reset();
    host.open(() => null, false);
    await Promise.resolve();
    context.mock.timers.tick(0);
    assert.equal(host.getSnapshot().phase, "open");
    assert.equal(fixture.closeCalls, 1);
  } finally {
    host.reset();
    fixture.dispose();
  }
});

test("missing discovery fails visibly and reset permits rediscovery", () => {
  const fixture = popoutFixture();
  const report: string[] = [];
  const discover = fixture.webpack.getBulkKeyed;
  const host = new PopoutHost(
    fixture.webpack,
    fixture.main.window.document,
    "",
    (code) => report.push(code),
  );
  try {
    fixture.breakDiscovery();
    host.open(() => null, true);
    assert.equal(host.getSnapshot().phase, "error");
    assert.match(host.getSnapshot().message ?? "", /built-in call popout/);
    assert.deepEqual(report, ["window-open"]);
    fixture.webpack.getBulkKeyed = discover;
    host.reset();
    host.open(() => null, true);
    assert.equal(host.getSnapshot().phase, "open");
  } finally {
    host.reset();
    fixture.dispose();
  }
});

test("window setup has a bounded timeout and closes an orphaned popout", (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const fixture = popoutFixture();
  fixture.exposeWindow = false;
  const report: string[] = [];
  const host = new PopoutHost(
    fixture.webpack,
    fixture.main.window.document,
    "",
    (code) => report.push(code),
  );
  try {
    host.open(() => null, false);
    assert.equal(host.getSnapshot().phase, "opening");
    for (let i = 0; i < 50; i++) context.mock.timers.tick(100);
    assert.equal(host.getSnapshot().phase, "error");
    assert.equal(fixture.closeCalls, 1);
    assert.equal(fixture.store.listeners.size, 0);
    assert.deepEqual(report, ["window-timeout"]);
    fixture.exposeWindow = true;
    context.mock.timers.tick(10000);
    assert.equal(host.getSnapshot().phase, "error");
  } finally {
    host.reset();
    fixture.dispose();
  }
});

test("stop during pending setup cancels all future work", (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const fixture = popoutFixture();
  fixture.exposeWindow = false;
  const host = new PopoutHost(
    fixture.webpack,
    fixture.main.window.document,
    "",
    () => {},
  );
  try {
    host.open(() => null, true);
    host.reset();
    fixture.exposeWindow = true;
    context.mock.timers.tick(10000);
    assert.equal(host.getSnapshot().phase, "closed");
    assert.equal(fixture.store.listeners.size, 0);
  } finally {
    host.reset();
    fixture.dispose();
  }
});

test("a mismatched window store can never close or style the main Discord window", () => {
  const fixture = popoutFixture();
  fixture.target.document = fixture.main.window.document;
  const reports: string[] = [];
  const host = new PopoutHost(
    fixture.webpack,
    fixture.main.window.document,
    "",
    (code) => reports.push(code),
  );
  try {
    host.open(() => null, true);
    assert.equal(host.getSnapshot().phase, "error");
    assert.equal(fixture.target.closed, false);
    assert.equal(fixture.main.window.document.querySelector("style"), null);
    assert.deepEqual(reports, ["window-setup"]);
  } finally {
    host.reset();
    fixture.dispose();
  }
});

test("pin action failures are visible and do not report success", () => {
  const fixture = popoutFixture();
  const reports: string[] = [];
  const host = new PopoutHost(
    fixture.webpack,
    fixture.main.window.document,
    "",
    (code) => reports.push(code),
  );
  try {
    host.open(() => null, true);
    fixture.actions.setAlwaysOnTop = () => {
      throw new Error("private internals");
    };
    assert.equal(host.setPinned(false), false);
    assert.equal(host.getSnapshot().pinned, true);
    assert.match(host.getSnapshot().message ?? "", /rejected the pin change/);
    assert.deepEqual(reports, ["window-pin"]);
  } finally {
    host.reset();
    fixture.dispose();
  }
});

test("third-party exceptions cannot inject private text into diagnostics", () => {
  const fixture = popoutFixture();
  const messages: string[] = [];
  fixture.webpack.getBulkKeyed = () => {
    throw new Error("Discord's desktop private exception details");
  };
  const host = new PopoutHost(
    fixture.webpack,
    fixture.main.window.document,
    "",
    (_code, message) => messages.push(message),
  );
  try {
    host.open(() => null, true);
    assert.equal(host.getSnapshot().phase, "error");
    assert.doesNotMatch(
      JSON.stringify(host.diagnostics()),
      /private exception/,
    );
    assert.doesNotMatch(JSON.stringify(messages), /private exception/);
  } finally {
    host.reset();
    fixture.dispose();
  }
});

test("discovery maps minified actions by source markers and accepts React wrappers", () => {
  const fixture = popoutFixture();
  const host = new PopoutHost(
    fixture.webpack,
    fixture.main.window.document,
    "",
    () => {},
  );
  try {
    host.open(() => null, false);
    const map = fixture.actionMap();
    const filter = map?.open;
    assert.ok(callable(filter));
    assert.equal(
      filter(function a() {
        return { type: "POPOUT_WINDOW_OPEN" };
      }),
      true,
    );
    assert.equal(
      filter(() => ({ type: "UNRELATED_ACTION" })),
      false,
    );
    function render() {
      return { guestWindow: true, windowKey: "test" };
    }
    assert.equal(isPopoutComponent(render), true);
    assert.equal(isPopoutComponent({ render }), true);
    assert.equal(isPopoutComponent({ type: render }), true);
    assert.equal(
      isPopoutComponent(() => null),
      false,
    );
  } finally {
    host.reset();
    fixture.dispose();
  }
});
