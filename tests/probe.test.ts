import { test } from "node:test";
import assert from "node:assert/strict";
import { collectProbe } from "../src/probe.ts";
import type { Webpack } from "../src/api.ts";

test("probe reports loaded candidates without calling store or keyboard methods", () => {
  let calls = 0;
  const neverCall = () => {
    calls++;
  };
  const stores: Record<string, unknown> = {
    SoundboardStore: { getSounds: neverCall, getSoundById: neverCall },
    RTCConnectionStore: { getChannelId: neverCall },
  };
  function candidate() {
    return "GUILD_SOUNDBOARD_SOUND_PLAY_LOCALLY";
  }
  const webpack: Webpack = {
    getStore: (name) => stores[name] as Record<string, unknown> | undefined,
    getModule: () => undefined,
    getModules: (filter) => {
      const owner = { z: candidate };
      return filter(candidate, undefined, "12345")
        ? [
            [owner, "z"],
            [owner, "z"],
          ]
        : [];
    },
  };
  const native = {
    nativeModules: {
      requireModule: (name: string) => {
        assert.equal(name, "discord_utils");
        return {
          inputEventRegister: neverCall,
          inputEventUnregister: neverCall,
        };
      },
    },
  };
  const report = collectProbe(webpack, native, "fixture");
  assert.equal(report.stores.SoundboardStore.status, "present");
  assert.equal(
    report.stores.SoundboardStore.methods.getSoundsForGuild,
    "missing",
  );
  assert.equal(report.nativeKeyboard.methods.inputEventRegister, "present");
  assert.equal(
    report.nativeKeyboard.methods.inputCaptureRegisterElement,
    "missing",
  );
  assert.equal(report.markers.localPlaybackDispatch.count, 1);
  assert.deepEqual(report.markers.localPlaybackDispatch.candidates, [
    { module: "12345", export: "z", arity: 0 },
  ]);
  assert.equal(report.markers.oldPlaybackSignature.count, 0);
  assert.equal(calls, 0);
  assert.doesNotMatch(JSON.stringify(report), /return "GUILD/);
});

test("probe reports discovery errors without exposing exception contents", () => {
  const webpack: Webpack = {
    getStore: () => {
      throw new Error("private store details");
    },
    getModule: () => undefined,
    getModules: () => {
      throw new Error("private module details");
    },
  };
  const native = {
    nativeModules: {
      requireModule: () => {
        throw new Error("private native details");
      },
    },
  };
  const report = collectProbe(webpack, native, "fixture");
  assert.equal(report.stores.SoundboardStore.status, "error");
  assert.equal(report.markers.localPlaybackDispatch.status, "error");
  assert.equal(report.nativeKeyboard.status, "error");
  assert.doesNotMatch(JSON.stringify(report), /private/);
});

test("missing discovery is reported as unavailable, not zero matches", () => {
  const webpack: Webpack = {
    getStore: () => undefined,
    getModule: () => undefined,
  };
  const report = collectProbe(webpack, undefined, "fixture");
  assert.equal(report.markers.soundboardSendRoute.status, "unavailable");
  assert.equal(report.markers.soundboardSendRoute.count, null);
});

test("the playback action marker distinguishes the send path from local-only playback", () => {
  function send() {
    return "SEND_SOUNDBOARD_SOUND SOUNDBOARD_TRACK_USAGE __OVERLAY__";
  }
  function local() {
    return "GUILD_SOUNDBOARD_SOUND_PLAY_LOCALLY";
  }
  const webpack: Webpack = {
    getStore: () => undefined,
    getModule: () => undefined,
    getModules: (filter) => [send, local].filter(filter),
  };
  const report = collectProbe(webpack, undefined, "fixture");
  assert.equal(report.markers.soundboardPlaybackAction.count, 1);
  assert.equal(report.markers.localPlaybackDispatch.count, 1);
});
