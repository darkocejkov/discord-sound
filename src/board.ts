import { call, callable, record } from "./api.ts";
import type { Api, Report, Store, Webpack } from "./api.ts";
import {
  defaultLayout,
  emptyLayouts,
  MAX_SIZE,
  readLayouts,
  visiblePad,
} from "./layout.ts";
import type { Layout, Pad, SavedLayouts } from "./layout.ts";
import { nativeKeys, shortcutId } from "./shortcuts.ts";
import type { Shortcut } from "./shortcuts.ts";
import { playServerSound, serverSounds, voiceContext } from "./soundboard.ts";
import type { Sound } from "./soundboard.ts";

type Registration = {
  id: number;
  signature: string;
  utils: Record<string, unknown>;
  held: boolean;
};
export type BoardSnapshot = {
  guildId: string | null;
  guildName: string | null;
  layout: Layout;
  sounds: Sound[] | null;
  status: string;
  warnings: string[];
  recording: string | null;
  editable: boolean;
};

const EMPTY_PAD: Pad = { soundId: null, shortcut: null };
const KNOWN_ERRORS = [
  "Discord's voice channel information is unavailable.",
  "Join a server voice channel to use the soundboard.",
  "Discord's soundboard store is unavailable.",
  "Discord returned an unexpected sound list.",
  "The voice server changed. Reconnect before playing this sound.",
  "Discord's mute state is unavailable.",
  "Unmute and undeafen before playing a sound.",
  "This sound is no longer available on the current server.",
  "Discord module search is unavailable.",
  "Discord playback discovery failed.",
  "Discord's playback action is unavailable. Open Discord's soundboard and retry.",
];

export class SoundBoard {
  private layouts: SavedLayouts = emptyLayouts();
  private listeners = new Set<() => void>();
  private cleanups: (() => void)[] = [];
  private registrations = new Map<string, Registration>();
  private failedShortcuts = new Set<string>();
  private active = false;
  private storageAvailable = true;
  private widgetDocument?: Document;
  private snapshot: BoardSnapshot = {
    guildId: null,
    guildName: null,
    layout: defaultLayout(),
    sounds: null,
    status: "Join a server voice channel to load its sounds.",
    warnings: [],
    recording: null,
    editable: true,
  };

  constructor(
    private webpack: Webpack,
    private native: unknown,
    private api: Api,
    private mainDocument: Document,
    private report: Report,
    private randomId: () => number,
  ) {}

  getSnapshot = (): BoardSnapshot => this.snapshot;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private update(patch: Partial<BoardSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }
  private message(error: unknown, fallback: string): string {
    return error instanceof Error && KNOWN_ERRORS.includes(error.message)
      ? error.message
      : fallback;
  }
  private fail(code: string, message: string): void {
    this.update({ status: message });
    this.report(code, message);
  }

  start(): void {
    if (this.active) return;
    this.active = true;
    try {
      this.layouts = readLayouts(this.api.Data.load("layouts"));
    } catch {
      this.storageAvailable = false;
      this.update({ editable: false });
      this.fail(
        "layout-load",
        "Saved layouts could not be read. They have not been changed.",
      );
    }
    this.connect();
  }

  connect = (): void => {
    if (!this.active) return;
    this.removeStoreListeners();
    const seen = new Set<Store>();
    let missing = false;
    for (const name of [
      "RTCConnectionStore",
      "VoiceStateStore",
      "ChannelStore",
      "GuildStore",
      "SoundboardStore",
      "MediaEngineStore",
    ]) {
      try {
        const store = this.webpack.getStore(name);
        if (!store || seen.has(store)) continue;
        seen.add(store);
        if (
          !callable(store.addChangeListener) ||
          !callable(store.removeChangeListener)
        ) {
          missing = true;
          continue;
        }
        call(store, "addChangeListener", this.onStoreChange);
        this.cleanups.push(() => {
          call(store, "removeChangeListener", this.onStoreChange);
        });
      } catch {
        missing = true;
      }
    }
    if (missing)
      this.report(
        "store-subscription",
        "Some Discord updates may not appear automatically. Use Refresh.",
      );
    this.failedShortcuts.clear();
    this.refresh();
  };

  private onStoreChange = (): void => {
    this.refresh();
  };
  private removeStoreListeners(): void {
    for (const cleanup of this.cleanups.splice(0)) {
      try {
        cleanup();
      } catch {
        this.report(
          "store-cleanup",
          "A Discord listener could not be removed. Restart Discord before retrying.",
        );
      }
    }
  }

  refresh = (): void => {
    if (!this.active) return;
    try {
      const context = voiceContext(this.webpack);
      if (!context) {
        this.update({
          guildId: null,
          guildName: null,
          layout: defaultLayout(),
          sounds: null,
          recording: null,
          status: "Join a server voice channel to load its sounds.",
        });
        this.syncShortcuts();
        return;
      }
      if (!/^\d{1,32}$/.test(context.guildId))
        throw new Error("Invalid server identifier");
      const changed = context.guildId !== this.snapshot.guildId;
      if (changed) this.failedShortcuts.clear();
      const sounds = serverSounds(this.webpack, context.guildId);
      const guild = record(
        call(this.webpack.getStore("GuildStore"), "getGuild", context.guildId),
      );
      const status =
        sounds === null
          ? "Open Discord's soundboard, then select Refresh."
          : sounds.length === 0
            ? "This server has no soundboard sounds."
            : changed
              ? "Drag a sound onto a pad, or select a sound then select a pad."
              : this.snapshot.status;
      this.update({
        guildId: context.guildId,
        guildName: typeof guild?.name === "string" ? guild.name : null,
        layout: this.layouts.servers[context.guildId] ?? defaultLayout(),
        sounds,
        status,
        ...(changed ? { recording: null } : {}),
      });
      this.syncShortcuts();
    } catch (error) {
      this.update({
        guildId: null,
        guildName: null,
        layout: defaultLayout(),
        sounds: null,
        recording: null,
        status: this.message(
          error,
          "Could not read the voice server or soundboard. Select Refresh to retry.",
        ),
      });
      this.syncShortcuts();
    }
  };

  setWidgetDocument(doc: Document | undefined): void {
    this.widgetDocument = doc;
  }
  private isTyping(): boolean {
    return [this.mainDocument, this.widgetDocument].some((doc) => {
      if (!doc?.hasFocus()) return false;
      const element = doc.activeElement;
      return !!element?.closest(
        "input, textarea, select, [contenteditable]:not([contenteditable='false'])",
      );
    });
  }

  private saveLayout(layout: Layout): boolean {
    const guildId = this.snapshot.guildId;
    if (!guildId || !this.storageAvailable) {
      this.fail(
        "layout-save",
        "The layout cannot be saved. Check the voice connection and saved data.",
      );
      return false;
    }
    const next: SavedLayouts = {
      ...this.layouts,
      servers: { ...this.layouts.servers, [guildId]: layout },
    };
    try {
      this.api.Data.save("layouts", next);
    } catch {
      this.fail(
        "layout-save",
        "Could not save this change. The existing layout was kept.",
      );
      return false;
    }
    this.layouts = next;
    this.update({ layout });
    this.failedShortcuts.clear();
    this.syncShortcuts();
    return true;
  }

  resize = (size: number): void => {
    if (!Number.isInteger(size) || size < 1 || size > MAX_SIZE) return;
    if (this.saveLayout({ ...this.snapshot.layout, size }))
      this.update({
        status:
          "Grid resized. Pads outside the grid are kept and their shortcuts are inactive.",
      });
  };

  private updatePad(key: string, patch: Partial<Pad>): boolean {
    if (!visiblePad(key, this.snapshot.layout.size)) return false;
    const layout = this.snapshot.layout;
    const pad = { ...(layout.pads[key] ?? EMPTY_PAD), ...patch };
    const pads = { ...layout.pads };
    if (pad.soundId === null && pad.shortcut === null) delete pads[key];
    else pads[key] = pad;
    return this.saveLayout({ ...layout, pads });
  }

  assign = (key: string, soundId: string): boolean => {
    const sound = this.snapshot.sounds?.find(
      (item) => item.id === soundId && item.available,
    );
    if (!sound) {
      this.fail(
        "assign-sound",
        "That sound is unavailable. Refresh the server sound bank.",
      );
      return false;
    }
    if (!this.updatePad(key, { soundId })) return false;
    this.update({ status: `Assigned ${sound.name}.` });
    return true;
  };

  clearSound = (key: string): void => {
    if (this.updatePad(key, { soundId: null }))
      this.update({ status: "Sound removed. The pad's shortcut is kept." });
  };

  recordShortcut = (key: string | null): void => {
    if (key === null && this.snapshot.recording === null) return;
    if (key !== null && !visiblePad(key, this.snapshot.layout.size)) return;
    this.update({
      recording: key,
      status: key
        ? "Press a shortcut. Escape cancels."
        : "Shortcut recording cancelled.",
    });
  };

  unsupportedShortcut = (): void => {
    this.update({
      status:
        "That key is not supported. Try a letter, number, function key, or common navigation key.",
    });
  };

  setShortcut = (key: string, shortcut: Shortcut | null): boolean => {
    if (shortcut) {
      const other = Object.entries(this.snapshot.layout.pads).find(
        ([candidate, pad]) =>
          candidate !== key &&
          pad.shortcut &&
          shortcutId(pad.shortcut) === shortcutId(shortcut),
      );
      if (other) {
        this.update({
          status:
            "That shortcut is already assigned to another pad, including hidden pads.",
        });
        return false;
      }
    }
    if (!this.updatePad(key, { shortcut })) return false;
    this.update({
      recording: null,
      status: shortcut
        ? "Shortcut saved. Discord and other applications may also use this combination."
        : "Shortcut removed.",
    });
    return true;
  };

  play = (key: string): void => {
    if (!this.active || !visiblePad(key, this.snapshot.layout.size)) return;
    const guildId = this.snapshot.guildId;
    const soundId = this.snapshot.layout.pads[key]?.soundId;
    if (!guildId || !soundId) return;
    try {
      playServerSound(this.webpack, guildId, soundId);
      this.update({
        status:
          "Playback requested. Discord controls permissions and cooldowns.",
      });
    } catch (error) {
      this.fail(
        "playback",
        this.message(error, "Discord could not start playback."),
      );
    }
  };

  private keyboardUtils(): Record<string, unknown> {
    const native = record(this.native);
    if (record(native?.process)?.platform !== "win32")
      throw new Error("Global shortcuts currently require Windows.");
    const modules = record(native?.nativeModules);
    if (!callable(modules?.requireModule))
      throw new Error("Discord's native keyboard is unavailable.");
    const utils = record(modules.requireModule.call(modules, "discord_utils"));
    if (
      !utils ||
      !callable(utils.inputEventRegister) ||
      !callable(utils.inputEventUnregister)
    )
      throw new Error("Discord's native keyboard is unavailable.");
    return utils;
  }

  private unregister(key: string): void {
    const registration = this.registrations.get(key);
    if (!registration) return;
    this.registrations.delete(key);
    try {
      if (!callable(registration.utils.inputEventUnregister))
        throw new Error("Unavailable");
      call(registration.utils, "inputEventUnregister", registration.id);
    } catch {
      this.report(
        "shortcut-cleanup",
        "A shortcut could not be unregistered. Restart Discord to clear it.",
      );
    }
  }

  private syncShortcuts(): void {
    const previousFailures = this.failedShortcuts.size;
    const guildId = this.snapshot.guildId;
    const desired = new Map<string, Shortcut>();
    if (guildId) {
      for (const [key, pad] of Object.entries(this.snapshot.layout.pads)) {
        if (
          visiblePad(key, this.snapshot.layout.size) &&
          pad.soundId &&
          pad.shortcut
        )
          desired.set(key, pad.shortcut);
      }
      for (const key of this.failedShortcuts) {
        if (!desired.has(key)) this.failedShortcuts.delete(key);
      }
    }
    for (const [key, registration] of this.registrations) {
      const shortcut = desired.get(key);
      if (
        !shortcut ||
        registration.signature !== `${guildId}:${shortcutId(shortcut)}`
      )
        this.unregister(key);
    }
    for (const [key, shortcut] of desired) {
      if (this.registrations.has(key) || this.failedShortcuts.has(key))
        continue;
      try {
        const utils = this.keyboardUtils();
        let id = this.randomId();
        for (
          let attempt = 0;
          [...this.registrations.values()].some((value) => value.id === id);
          attempt++
        ) {
          if (attempt === 10)
            throw new Error("Could not allocate a shortcut identifier.");
          id = this.randomId();
        }
        const registration: Registration = {
          id,
          signature: `${guildId}:${shortcutId(shortcut)}`,
          utils,
          held: false,
        };
        const result = call(
          utils,
          "inputEventRegister",
          id,
          nativeKeys(shortcut),
          (down: unknown) => {
            if (!this.active || this.registrations.get(key) !== registration)
              return;
            if (down === false || down === 0) {
              registration.held = false;
              return;
            }
            if (down !== true && down !== 1) return;
            if (registration.held) return;
            registration.held = true;
            if (!this.snapshot.recording && !this.isTyping()) this.play(key);
          },
          { focused: true, blurred: true, keydown: true, keyup: true },
        );
        if (result === false) throw new Error("Discord rejected the shortcut.");
        this.registrations.set(key, registration);
      } catch {
        this.failedShortcuts.add(key);
      }
    }
    const warnings = [
      ...(!this.storageAvailable
        ? [
            "Saved layouts could not be read. Editing is disabled to protect them.",
          ]
        : []),
      ...(this.failedShortcuts.size
        ? [
            `${this.failedShortcuts.size} shortcut(s) could not be registered. Use Refresh to retry.`,
          ]
        : []),
    ];
    this.update({ warnings });
    if (this.failedShortcuts.size > previousFailures)
      this.report(
        "shortcut-register",
        "One or more shortcuts could not be registered. Open the soundboard and select Refresh.",
      );
  }

  retry = (): void => {
    this.failedShortcuts.clear();
    this.connect();
  };

  stop(): void {
    this.active = false;
    this.removeStoreListeners();
    for (const key of [...this.registrations.keys()]) this.unregister(key);
    this.widgetDocument = undefined;
    this.listeners.clear();
  }
}
