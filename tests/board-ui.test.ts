import { test } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { DiscordSoundboard } from "../src/board-index.ts";
import { popoutFixture, TestStore } from "./fixtures.ts";

test("bank selection and drag assign pads without playing them", async () => {
  const fixture = popoutFixture();
  Object.defineProperty(
    fixture.child.window.HTMLElement.prototype,
    "attachEvent",
    { value: () => {}, configurable: true },
  );
  Object.defineProperty(
    fixture.child.window.HTMLElement.prototype,
    "detachEvent",
    { value: () => {}, configurable: true },
  );
  const globals = ["document", "window", "IS_REACT_ACT_ENVIRONMENT"] as const;
  const previous = globals.map((key) =>
    Object.getOwnPropertyDescriptor(globalThis, key),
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
  const callbacks = new Map<number, (down: unknown) => void>();
  Object.defineProperty(fixture.main.window, "DiscordNative", {
    value: {
      process: { platform: "win32" },
      nativeModules: {
        requireModule: () => ({
          inputEventRegister: (
            id: number,
            _keys: unknown,
            callback: (down: unknown) => void,
          ) => {
            callbacks.set(id, callback);
          },
          inputEventUnregister: (id: number) => {
            callbacks.delete(id);
          },
        }),
      },
    },
    configurable: true,
  });
  const baseGetStore = fixture.webpack.getStore;
  const stores: Record<string, TestStore> = {
    RTCConnectionStore: new TestStore({ getChannelId: () => "voice" }),
    VoiceStateStore: new TestStore({}),
    ChannelStore: new TestStore({ getChannel: () => ({ guild_id: "111" }) }),
    GuildStore: new TestStore({ getGuild: () => ({ name: "Test server" }) }),
    SoundboardStore: new TestStore({
      getSoundsForGuild: () => [
        { soundId: "one", name: "First", available: true },
        { soundId: "two", name: "Second", available: true },
      ],
    }),
    MediaEngineStore: new TestStore({
      isSelfMute: () => false,
      isSelfDeaf: () => false,
    }),
  };
  fixture.webpack.getStore = (name) => stores[name] ?? baseGetStore(name);
  let saved: unknown;
  let playbackCalls = 0;
  function playback(
    _sound: unknown,
    _channel: unknown,
    _location: unknown,
    _extra: unknown,
  ) {
    void "SEND_SOUNDBOARD_SOUND SOUNDBOARD_TRACK_USAGE";
    void [_sound, _channel, _location, _extra];
    playbackCalls++;
  }
  fixture.webpack.getModules = (filter) => [playback].filter(filter);
  class MockBd {
    static React = React;
    static Webpack = fixture.webpack;
    Data = {
      load: () => saved,
      save: (_key: string, value: unknown) => {
        saved = structuredClone(value);
      },
    };
    Logger = { error: () => {}, info: () => {} };
    UI = { showToast: () => {}, alert: () => {} };
  }
  const plugin = new DiscordSoundboard(undefined, MockBd);
  const container = fixture.child.window.document.getElementById("root");
  assert.ok(container);
  const root = createRoot(container);
  try {
    plugin.start();
    await React.act(async () => {
      root.render(fixture.render());
    });
    const bank = container.querySelectorAll<HTMLButtonElement>(".sound-item");
    const pads = container.querySelectorAll<HTMLButtonElement>(".pad-play");
    assert.equal(pads.length, 9);
    await React.act(async () => {
      bank[0].click();
    });
    await React.act(async () => {
      pads[0].click();
    });
    assert.match(pads[0].textContent ?? "", /First/);
    assert.equal(playbackCalls, 0);
    await React.act(async () => {
      pads[0].click();
    });
    assert.equal(playbackCalls, 1);
    const keyButton = container.querySelector<HTMLButtonElement>(".pad-key");
    assert.ok(keyButton);
    await React.act(async () => {
      keyButton.click();
    });
    const input = container.querySelector<HTMLInputElement>(".pad-recorder");
    assert.ok(input);
    await React.act(async () => {
      input.dispatchEvent(
        new fixture.child.window.KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          code: "F9",
          key: "F9",
          ctrlKey: true,
          altKey: true,
        }),
      );
    });
    assert.match(
      container.querySelector(".pad-key")?.textContent ?? "",
      /Ctrl \+ Alt \+ F9/,
    );
    const shortcutCallback = [...callbacks.values()][0];
    assert.ok(shortcutCallback);
    await React.act(async () => {
      shortcutCallback(true);
      shortcutCallback(false);
    });
    assert.equal(playbackCalls, 2);
    const drop = new fixture.child.window.Event("drop", {
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(drop, "dataTransfer", {
      value: { getData: () => "two" },
    });
    await React.act(async () => {
      pads[1].dispatchEvent(drop);
    });
    assert.match(pads[1].textContent ?? "", /Second/);
    assert.equal(playbackCalls, 2);
    assert.ok(saved);
    await React.act(async () => {
      root.unmount();
    });
    shortcutCallback(true);
    shortcutCallback(false);
    assert.equal(playbackCalls, 3);
    plugin.stop();
    assert.equal(callbacks.size, 0);
  } finally {
    plugin.stop();
    fixture.dispose();
    globals.forEach((key, index) => {
      if (previous[index])
        Object.defineProperty(globalThis, key, previous[index]);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
});
