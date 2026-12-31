import { test } from "node:test";
import assert from "node:assert/strict";
import { LiveTest } from "../src/live-test.ts";
import type { Webpack } from "../src/api.ts";

function fixture() {
  let guild = "guild-a";
  let muted = false;
  const sound = { soundId: "sound-a", name: "Test", available: true };
  const calls: unknown[][] = [];
  const unregister: number[] = [];
  let keyCallback: ((down: unknown) => void) | undefined;
  function playback(a: unknown, b: unknown, c: unknown, d: unknown) {
    void "SEND_SOUNDBOARD_SOUND SOUNDBOARD_TRACK_USAGE";
    calls.push([a, b, c, d]);
  }
  function another(a: unknown, b: unknown, c: unknown, d: unknown) {
    void "SEND_SOUNDBOARD_SOUND SOUNDBOARD_TRACK_USAGE";
    calls.push([a, b, c, d]);
  }
  let candidates = [playback];
  const stores: Record<string, Record<string, unknown>> = {
    RTCConnectionStore: { getChannelId: () => "channel-a" },
    ChannelStore: { getChannel: () => ({ guild_id: guild }) },
    SoundboardStore: {
      getSoundsForGuild: (id: string) => (id === "guild-a" ? [sound] : []),
    },
    MediaEngineStore: { isSelfMute: () => muted, isSelfDeaf: () => false },
  };
  const webpack: Webpack = {
    getStore: (name) => stores[name],
    getModule: () => undefined,
    getModules: (filter) => candidates.filter(filter),
  };
  const native = {
    nativeModules: {
      requireModule: () => ({
        inputEventRegister: (
          _id: number,
          _keys: unknown,
          callback: (down: unknown) => void,
        ) => {
          keyCallback = callback;
        },
        inputEventUnregister: (id: number) => unregister.push(id),
      }),
    },
  };
  const test = new LiveTest(webpack, native, () => 123456);
  return {
    test,
    calls,
    sound,
    unregister,
    setGuild: (value: string) => {
      guild = value;
    },
    setMuted: (value: boolean) => {
      muted = value;
    },
    setCandidates: (count: number) => {
      candidates = count === 0 ? [] : [playback, another];
    },
    press: (down: unknown) => keyCallback?.(down),
  };
}

test("playback requires selection and uses current server sound with the matching action", () => {
  const f = fixture();
  f.test.refresh();
  f.test.play();
  assert.equal(f.calls.length, 0);
  f.test.select("sound-a");
  f.test.play();
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0][0], f.sound);
  assert.equal(f.calls[0][1], "channel-a");
  assert.match(f.test.getSnapshot().status, /Playback requested/);
});

test("playback refuses stale selection and mute states", () => {
  const f = fixture();
  f.test.refresh();
  f.test.select("sound-a");
  f.setMuted(true);
  f.test.play();
  f.setMuted(false);
  f.setGuild("guild-b");
  f.test.play();
  assert.equal(f.calls.length, 0);
  assert.match(f.test.getSnapshot().status, /current voice server/);
});

test("the test shortcut counts presses but never plays and is unregistered on stop", () => {
  const f = fixture();
  f.test.enableShortcut();
  f.press(false);
  f.press(true);
  f.press(1);
  assert.equal(f.test.getSnapshot().shortcutPresses, 2);
  assert.equal(f.calls.length, 0);
  f.test.stop();
  f.press(true);
  assert.equal(f.test.getSnapshot().shortcutPresses, 2);
  assert.deepEqual(f.unregister, [123456]);
  f.test.stop();
  assert.deepEqual(f.unregister, [123456]);
});

test("missing and ambiguous playback actions are rejected", () => {
  const f = fixture();
  f.test.refresh();
  f.test.select("sound-a");
  f.setCandidates(0);
  f.test.play();
  assert.match(f.test.getSnapshot().status, /one compatible/);
  f.setCandidates(2);
  f.test.play();
  assert.match(f.test.getSnapshot().status, /one compatible/);
  assert.equal(f.calls.length, 0);
});
