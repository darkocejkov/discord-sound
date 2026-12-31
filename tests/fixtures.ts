import { JSDOM } from "jsdom";
import * as React from "react";
import { record } from "../src/api.ts";
import type { UnknownRecord, Webpack } from "../src/api.ts";

export class TestStore {
  [key: string]: unknown;
  listeners = new Set<() => void>();
  constructor(methods: UnknownRecord) {
    Object.assign(this, methods);
  }
  addChangeListener = (listener: () => void) => this.listeners.add(listener);
  removeChangeListener = (listener: () => void) =>
    this.listeners.delete(listener);
  emit = () => {
    for (const listener of this.listeners) listener();
  };
}

export function voiceFixture() {
  const state = {
    userId: "local-user" as string | null,
    channelId: "voice-channel" as string | null,
    connection: "RTC_CONNECTED" as unknown,
    connected: true as boolean | null,
    disconnected: false,
    effectiveMute: false as boolean | null,
    selfMute: false,
    deaf: false,
    speaking: false as boolean | null,
    serverMute: false,
    suppressed: false,
    throwRead: false,
    records: undefined as unknown,
  };
  const stores: Record<string, TestStore> = {
    UserStore: new TestStore({
      getCurrentUser: () => (state.userId ? { id: state.userId } : null),
      getUser: () => ({ globalName: "Fixture participant" }),
    }),
    VoiceStateStore: new TestStore({
      getCurrentClientVoiceChannelId: () => state.channelId,
      getVoiceStatesForChannel: () =>
        state.records ?? {
          local: {
            userId: state.userId,
            channelId: state.channelId,
            mute: state.serverMute,
            selfMute: state.selfMute,
            suppress: state.suppressed,
            selfDeaf: state.deaf,
            deaf: false,
          },
        },
    }),
    RTCConnectionStore: new TestStore({
      getChannelId: () => state.channelId,
      getState: () => state.connection,
      isConnected: () => state.connected,
      isDisconnected: () => state.disconnected,
    }),
    MediaEngineStore: new TestStore({
      isMute: () => {
        if (state.throwRead) throw new Error("sensitive exception details");
        return state.effectiveMute;
      },
      isSelfMute: () => state.selfMute,
      isSelfDeaf: () => state.deaf,
      isDeaf: () => state.deaf,
      isHardwareMute: () => false,
      isSelfMutedTemporarily: () => false,
    }),
    SpeakingStore: new TestStore({
      isCurrentUserSpeaking: () => state.speaking,
      isSpeaking: () => state.speaking,
    }),
    ChannelStore: new TestStore({
      getChannel: () => ({
        name: "Fixture channel",
        guild_id: "fixture-guild",
        type: 2,
      }),
    }),
    GuildStore: new TestStore({ getGuild: () => ({ name: "Fixture server" }) }),
  };
  const reports: [string, string][] = [];
  const webpack: Webpack = {
    getStore: (name) => stores[name],
    getModule: () => undefined,
  };
  return {
    state,
    stores,
    reports,
    webpack,
    report: (code: string, message: string) => reports.push([code, message]),
    flush: async () => {
      await Promise.resolve();
    },
  };
}

export function popoutFixture() {
  const main = new JSDOM("<!doctype html><div id='main'></div>");
  const child = new JSDOM("<!doctype html><div id='root'></div>");
  let open = false;
  let pinned = false;
  let exposeWindow = true;
  let openCalls = 0;
  let closeCalls = 0;
  let focusCalls = 0;
  let renderCallback: (() => React.ReactNode) | undefined;
  let query: UnknownRecord | undefined;
  const events = new EventTarget();
  const target = {
    document: child.window.document,
    closed: false,
    focus: () => {
      focusCalls++;
    },
    close: () => {
      target.closed = true;
    },
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  };
  const store = new TestStore({
    getWindow: () => (exposeWindow ? target : undefined),
    getWindowOpen: () => open,
    getIsAlwaysOnTop: () => pinned,
  });
  const actions = {
    open: (
      _key: unknown,
      render: () => React.ReactNode,
      options: { defaultAlwaysOnTop: boolean },
    ) => {
      openCalls++;
      open = true;
      target.closed = false;
      pinned = options.defaultAlwaysOnTop;
      renderCallback = render;
    },
    close: () => {
      closeCalls++;
      open = false;
      store.emit();
    },
    setAlwaysOnTop: (_key: unknown, value: boolean) => {
      pinned = value;
      store.emit();
    },
  };
  function PopoutWindow({ children }: { children?: React.ReactNode }) {
    const guestWindow = true;
    const windowKey = "fixture";
    return React.createElement(
      "section",
      { "data-guest": guestWindow, "data-window": windowKey },
      children,
    );
  }
  const webpack: Webpack = {
    getStore: (name) => (name === "PopoutWindowStore" ? store : undefined),
    getModule: () => undefined,
    Filters: { bySource: () => () => true },
    getBulkKeyed: (queries) => {
      query = queries;
      return { PopoutActions: actions, PopoutWindow };
    },
  };
  return {
    main,
    child,
    target,
    store,
    actions,
    webpack,
    events,
    get openCalls() {
      return openCalls;
    },
    get closeCalls() {
      return closeCalls;
    },
    get focusCalls() {
      return focusCalls;
    },
    get query() {
      return query;
    },
    set exposeWindow(value: boolean) {
      exposeWindow = value;
    },
    render: () => renderCallback?.(),
    dispose: () => {
      main.window.close();
      child.window.close();
    },
    breakDiscovery: () => {
      webpack.getBulkKeyed = () => ({});
    },
    dropWindow: () => {
      open = false;
      store.emit();
    },
    actionMap: () => record(record(query?.PopoutActions)?.map),
  };
}
