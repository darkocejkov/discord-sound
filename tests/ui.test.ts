import { test } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { DiscordSoundRecon } from "../src/index.ts";
import { DiscordSoundTest } from "../src/live-index.ts";
import type { Api } from "../src/api.ts";
import { popoutFixture } from "./fixtures.ts";

test("recon and live windows render and close", async (context) => {
  const fixture = popoutFixture();
  const previousDocument = Object.getOwnPropertyDescriptor(
    globalThis,
    "document",
  );
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousAct = Object.getOwnPropertyDescriptor(
    globalThis,
    "IS_REACT_ACT_ENVIRONMENT",
  );
  Object.defineProperty(globalThis, "document", {
    value: fixture.main.window.document,
    configurable: true,
  });

  await context.test(
    "live test window only loads sounds after the user requests it",
    async () => {
      const fixture = popoutFixture();
      const previousDocument = Object.getOwnPropertyDescriptor(
        globalThis,
        "document",
      );
      const previousWindow = Object.getOwnPropertyDescriptor(
        globalThis,
        "window",
      );
      const previousAct = Object.getOwnPropertyDescriptor(
        globalThis,
        "IS_REACT_ACT_ENVIRONMENT",
      );
      Object.defineProperty(globalThis, "document", {
        value: fixture.main.window.document,
        configurable: true,
      });
      Object.defineProperty(globalThis, "window", {
        value: fixture.main.window,
        configurable: true,
      });
      Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
        value: true,
        configurable: true,
      });
      let soundReads = 0;
      const originalGetStore = fixture.webpack.getStore;
      fixture.webpack.getStore = (name) => {
        if (name === "RTCConnectionStore")
          return { getChannelId: () => "channel" };
        if (name === "ChannelStore")
          return { getChannel: () => ({ guild_id: "guild" }) };
        if (name === "SoundboardStore")
          return {
            getSoundsForGuild: () => {
              soundReads++;
              return [{ soundId: "sound", name: "Test", available: true }];
            },
          };
        return originalGetStore(name);
      };
      class MockBd {
        static React = React;
        static Webpack = fixture.webpack;
        Data = { load: () => undefined, save: () => {} };
        Logger = { error: () => {}, info: () => {} };
        UI = { showToast: () => {}, alert: () => {} };
      }
      const plugin = new DiscordSoundTest(undefined, MockBd);
      const container = fixture.child.window.document.getElementById("root");
      assert.ok(container);
      const root = createRoot(container);
      try {
        plugin.start();
        await React.act(async () => {
          root.render(fixture.render());
        });
        assert.equal(soundReads, 0);
        const refresh = [...container.querySelectorAll("button")].find(
          (button) => button.textContent === "Refresh server sounds",
        );
        assert.ok(refresh);
        await React.act(async () => {
          refresh.click();
        });
        assert.equal(soundReads, 1);
        assert.match(
          container.querySelector("select")?.textContent ?? "",
          /Test/,
        );
        assert.equal(
          fixture.child.window.document.title,
          "Discord soundboard live test",
        );
        await React.act(async () => {
          root.unmount();
        });
        plugin.stop();
        assert.equal(fixture.closeCalls, 1);
      } finally {
        plugin.stop();
        fixture.dispose();
        for (const [key, descriptor] of [
          ["document", previousDocument],
          ["window", previousWindow],
          ["IS_REACT_ACT_ENVIRONMENT", previousAct],
        ] as const) {
          if (descriptor) Object.defineProperty(globalThis, key, descriptor);
          else Reflect.deleteProperty(globalThis, key);
        }
      }
    },
  );
  Object.defineProperty(globalThis, "window", {
    value: fixture.main.window,
    configurable: true,
  });
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    value: true,
    configurable: true,
  });
  const api: Api = {
    Data: { load: () => undefined, save: () => {} },
    Logger: { error: () => {}, info: () => {} },
    UI: { showToast: () => {}, alert: () => {} },
  };
  class MockBd {
    static React = React;
    static Webpack = fixture.webpack;
    static version = "fixture";
    Data = api.Data;
    Logger = api.Logger;
    UI = api.UI;
  }
  const plugin = new DiscordSoundRecon(undefined, MockBd);
  const container = fixture.child.window.document.getElementById("root");
  assert.ok(container);
  const root = createRoot(container);
  try {
    plugin.start();
    await React.act(async () => {
      root.render(fixture.render());
    });
    const buttons = [...container.querySelectorAll("button")];
    const run = buttons.find((button) => button.textContent === "Run probe");
    assert.ok(run);
    await React.act(async () => {
      run.click();
    });
    const text = container.querySelector("textarea")?.value;
    assert.ok(text);
    assert.equal(JSON.parse(text).betterDiscordVersion, "fixture");
    assert.equal(
      fixture.child.window.document.title,
      "Discord soundboard recon",
    );
    await React.act(async () => {
      root.unmount();
    });
    plugin.stop();
    assert.equal(fixture.closeCalls, 1);
  } finally {
    plugin.stop();
    fixture.dispose();
    for (const [key, descriptor] of [
      ["document", previousDocument],
      ["window", previousWindow],
      ["IS_REACT_ACT_ENVIRONMENT", previousAct],
    ] as const) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
