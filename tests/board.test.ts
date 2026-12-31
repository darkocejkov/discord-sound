import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { SoundBoard } from "../src/board.ts";
import { fromKeyEvent, nativeKeys, shortcutId } from "../src/shortcuts.ts";
import type { Api, Webpack } from "../src/api.ts";
import type { SavedLayouts } from "../src/layout.ts";
import { TestStore } from "./fixtures.ts";

const shortcut = {
  code: "F9",
  ctrl: true,
  alt: true,
  shift: false,
  meta: false,
};

function fixture(initial?: unknown) {
  const dom = new JSDOM("<!doctype html><body></body>");
  let saved: unknown = initial;
  let guild = "111";
  let inVoice = true;
  let failSave = false;
  const plays: unknown[][] = [];
  const registrations = new Map<number, (down: unknown) => void>();
  const unregistered: number[] = [];
  const reports: string[] = [];
  let nextId = 100;
  function playback(
    sound: unknown,
    channel: unknown,
    location: unknown,
    extra: unknown,
  ) {
    void "SEND_SOUNDBOARD_SOUND SOUNDBOARD_TRACK_USAGE";
    plays.push([sound, channel, location, extra]);
  }
  const stores: Record<string, TestStore> = {
    RTCConnectionStore: new TestStore({
      getChannelId: () => (inVoice ? "voice" : null),
    }),
    VoiceStateStore: new TestStore({}),
    ChannelStore: new TestStore({ getChannel: () => ({ guild_id: guild }) }),
    GuildStore: new TestStore({
      getGuild: () => ({ name: `Server ${guild}` }),
    }),
    SoundboardStore: new TestStore({
      getSoundsForGuild: (id: string) => [
        {
          soundId: `sound-${id}`,
          name: `Sound ${id}`,
          emojiName: "🎵",
          available: true,
        },
      ],
    }),
    MediaEngineStore: new TestStore({
      isSelfMute: () => false,
      isSelfDeaf: () => false,
    }),
  };
  const webpack: Webpack = {
    getStore: (name) => stores[name],
    getModule: () => undefined,
    getModules: (filter) => [playback].filter(filter),
  };
  const native = {
    process: { platform: "win32" },
    nativeModules: {
      requireModule: () => ({
        inputEventRegister: (
          id: number,
          _keys: unknown,
          callback: (down: unknown) => void,
        ) => {
          registrations.set(id, callback);
        },
        inputEventUnregister: (id: number) => {
          unregistered.push(id);
          registrations.delete(id);
        },
      }),
    },
  };
  const api: Api = {
    Data: {
      load: () => saved,
      save: (_key, value) => {
        if (failSave) throw new Error("private");
        saved = structuredClone(value);
      },
    },
    Logger: { error: () => {}, info: () => {} },
    UI: { showToast: () => {}, alert: () => {} },
  };
  const create = () =>
    new SoundBoard(
      webpack,
      native,
      api,
      dom.window.document,
      (code) => reports.push(code),
      () => nextId++,
    );
  return {
    create,
    plays,
    document: dom.window.document,
    registrations,
    unregistered,
    reports,
    stores,
    get saved() {
      return saved;
    },
    setGuild: (value: string) => {
      guild = value;
      stores.RTCConnectionStore.emit();
    },
    disconnect: () => {
      inVoice = false;
      stores.RTCConnectionStore.emit();
    },
    failSave: () => {
      failSave = true;
    },
    dispose: () => dom.window.close(),
  };
}

test("assigned shortcut plays the pad once per press and unregisters on stop", () => {
  const f = fixture();
  const board = f.create();
  try {
    board.start();
    assert.equal(board.assign("0:0", "sound-111"), true);
    assert.equal(board.setShortcut("0:0", shortcut), true);
    const callback = [...f.registrations.values()][0];
    assert.ok(callback);
    callback(true);
    callback(true);
    assert.equal(f.plays.length, 1);
    callback(false);
    callback(true);
    assert.equal(f.plays.length, 2);
    callback(false);
    board.recordShortcut("0:0");
    callback(true);
    assert.equal(f.plays.length, 2);
    board.stop();
    callback(false);
    callback(true);
    assert.equal(f.plays.length, 2);
    assert.deepEqual(f.unregistered, [100]);
  } finally {
    board.stop();
    f.dispose();
  }
});

test("shortcuts do not play while Discord's focused document is editing text", () => {
  const f = fixture();
  const board = f.create();
  try {
    board.start();
    board.assign("0:0", "sound-111");
    board.setShortcut("0:0", shortcut);
    const callback = [...f.registrations.values()][0];
    assert.ok(callback);
    const input = f.document.createElement("textarea");
    f.document.body.append(input);
    input.focus();
    Object.defineProperty(f.document, "hasFocus", {
      value: () => true,
      configurable: true,
    });
    callback(true);
    callback(false);
    assert.equal(f.plays.length, 0);
    input.blur();
    callback(true);
    callback(false);
    assert.equal(f.plays.length, 1);
  } finally {
    board.stop();
    f.dispose();
  }
});

test("layouts persist per server and shrinking keeps hidden pads without active shortcuts", () => {
  const f = fixture();
  const board = f.create();
  try {
    board.start();
    board.assign("2:2", "sound-111");
    board.setShortcut("2:2", shortcut);
    assert.equal(f.registrations.size, 1);
    board.resize(2);
    assert.equal(f.registrations.size, 0);
    assert.equal(board.getSnapshot().layout.pads["2:2"].soundId, "sound-111");
    assert.equal(board.setShortcut("0:0", shortcut), false);
    f.setGuild("222");
    assert.equal(board.getSnapshot().layout.size, 3);
    board.assign("0:0", "sound-222");
    board.setShortcut("0:0", shortcut);
    assert.equal(f.registrations.size, 1);
    f.setGuild("111");
    assert.equal(f.registrations.size, 0);
    board.resize(3);
    assert.equal(f.registrations.size, 1);
    board.stop();
    const restored = f.create();
    restored.start();
    assert.equal(
      restored.getSnapshot().layout.pads["2:2"].soundId,
      "sound-111",
    );
    assert.equal(f.registrations.size, 1);
    f.disconnect();
    assert.equal(f.registrations.size, 0);
    restored.stop();
  } finally {
    board.stop();
    f.dispose();
  }
});

test("failed writes preserve the old layout and corrupt saved data is never overwritten", () => {
  const f = fixture();
  const board = f.create();
  try {
    board.start();
    board.assign("0:0", "sound-111");
    f.failSave();
    assert.equal(board.setShortcut("0:0", shortcut), false);
    assert.equal(board.getSnapshot().layout.pads["0:0"].shortcut, null);
    assert.equal(f.registrations.size, 0);
    assert.ok(f.reports.includes("layout-save"));
  } finally {
    board.stop();
    f.dispose();
  }
  const corrupt = { version: 42, data: "keep me" };
  const g = fixture(corrupt);
  const guarded = g.create();
  try {
    guarded.start();
    assert.equal(guarded.getSnapshot().editable, false);
    assert.equal(guarded.assign("0:0", "sound-111"), false);
    assert.equal(g.saved, corrupt);
  } finally {
    guarded.stop();
    g.dispose();
  }
});

test("key capture translates supported shortcuts and distinguishes duplicates", () => {
  assert.deepEqual(
    fromKeyEvent({
      code: "F9",
      ctrlKey: true,
      altKey: true,
      shiftKey: false,
      metaKey: false,
    }),
    shortcut,
  );
  assert.deepEqual(nativeKeys(shortcut), [
    [0, 162, 1],
    [0, 164, 1],
    [0, 120, 1],
  ]);
  assert.equal(
    fromKeyEvent({
      code: "MediaPlayPause",
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      metaKey: false,
    }),
    null,
  );
  assert.notEqual(
    shortcutId(shortcut),
    shortcutId({ ...shortcut, ctrl: false }),
  );
  const right = fromKeyEvent(
    {
      code: "F9",
      ctrlKey: true,
      altKey: false,
      shiftKey: false,
      metaKey: false,
    },
    new Set(["ControlRight"]),
  );
  assert.ok(right);
  assert.deepEqual(nativeKeys(right), [
    [0, 163, 1],
    [0, 120, 1],
  ]);
  assert.notEqual(
    shortcutId(right),
    shortcutId({ ...right, ctrlRight: false }),
  );
});

test("saved versioned layouts survive reconstruction", () => {
  const f = fixture();
  const first = f.create();
  first.start();
  first.assign("0:0", "sound-111");
  first.setShortcut("0:0", shortcut);
  first.stop();
  const saved = structuredClone(f.saved) as SavedLayouts;
  assert.equal(saved.servers["111"].pads["0:0"].soundId, "sound-111");
  const second = f.create();
  second.start();
  assert.deepEqual(second.getSnapshot().layout.pads["0:0"].shortcut, shortcut);
  second.stop();
  f.dispose();
});
