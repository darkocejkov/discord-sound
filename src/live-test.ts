import { call, callable, record } from "./api.ts";
import type { Webpack } from "./api.ts";

type Sound = { id: string; name: string };
export type LiveSnapshot = {
  sounds: Sound[];
  selected: string;
  status: string;
  shortcutActive: boolean;
  shortcutPresses: number;
};

export class LiveTest {
  private listeners = new Set<() => void>();
  private snapshot: LiveSnapshot = {
    sounds: [],
    selected: "",
    status: "Open Discord's soundboard in a voice channel, then refresh.",
    shortcutActive: false,
    shortcutPresses: 0,
  };
  private registration?: { utils: Record<string, unknown>; id: number };
  private active = true;

  constructor(
    private webpack: Webpack,
    private native: unknown,
    private randomId: () => number,
  ) {}

  getSnapshot = (): LiveSnapshot => this.snapshot;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private update(patch: Partial<LiveSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  private voiceContext(): { channelId: string; guildId: string } {
    const rtc = this.webpack.getStore("RTCConnectionStore");
    const channels = this.webpack.getStore("ChannelStore");
    const channelId = call(rtc, "getChannelId");
    if (typeof channelId !== "string" || !channelId)
      throw new Error("Join a server voice channel first.");
    const channel = record(call(channels, "getChannel", channelId));
    const guildId = channel?.guild_id ?? call(channel, "getGuildId");
    if (typeof guildId !== "string" || !guildId)
      throw new Error("The current voice channel's server is unavailable.");
    return { channelId, guildId };
  }

  refresh = (): void => {
    if (!this.active) return;
    try {
      const { guildId } = this.voiceContext();
      const store = this.webpack.getStore("SoundboardStore");
      if (!callable(store?.getSoundsForGuild))
        throw new Error("Discord's soundboard store is unavailable.");
      const raw = call(store, "getSoundsForGuild", guildId);
      if (!Array.isArray(raw))
        throw new Error(
          "Sounds are not loaded. Open Discord's soundboard and retry.",
        );
      const sounds = raw.flatMap((item): Sound[] => {
        const sound = record(item);
        if (
          typeof sound?.soundId !== "string" ||
          typeof sound.name !== "string" ||
          sound.available !== true
        )
          return [];
        return [{ id: sound.soundId, name: sound.name }];
      });
      this.update({
        sounds,
        selected: sounds.some((sound) => sound.id === this.snapshot.selected)
          ? this.snapshot.selected
          : "",
        status: sounds.length
          ? "Select a sound to test."
          : "No available server sounds were found.",
      });
    } catch (error) {
      this.update({
        sounds: [],
        selected: "",
        status:
          error instanceof Error &&
          [
            "Join a server voice channel first.",
            "The current voice channel's server is unavailable.",
            "Discord's soundboard store is unavailable.",
            "Sounds are not loaded. Open Discord's soundboard and retry.",
          ].includes(error.message)
            ? error.message
            : "Could not read the voice channel or soundboard store.",
      });
    }
  };

  select = (id: string): void => {
    if (!this.snapshot.sounds.some((sound) => sound.id === id)) return;
    this.update({ selected: id });
  };

  play = (): void => {
    if (!this.active) return;
    try {
      const { channelId, guildId } = this.voiceContext();
      const media = this.webpack.getStore("MediaEngineStore");
      if (!callable(media?.isSelfMute) || !callable(media?.isSelfDeaf))
        throw new Error("Discord's mute state is unavailable.");
      if (
        call(media, "isSelfMute") !== false ||
        call(media, "isSelfDeaf") !== false
      )
        throw new Error("Unmute and undeafen before testing playback.");
      const store = this.webpack.getStore("SoundboardStore");
      const sounds = call(store, "getSoundsForGuild", guildId);
      const sound = Array.isArray(sounds)
        ? sounds.find(
            (value) => record(value)?.soundId === this.snapshot.selected,
          )
        : undefined;
      if (!record(sound) || record(sound)?.available !== true)
        throw new Error(
          "Select an available sound from the current voice server.",
        );
      if (!this.webpack.getModules)
        throw new Error("Discord module search is unavailable.");
      const found = this.webpack.getModules(
        (value) => {
          if (!callable(value) || value.length !== 4) return false;
          const source = Function.prototype.toString.call(value);
          return (
            source.includes("SEND_SOUNDBOARD_SOUND") &&
            source.includes("SOUNDBOARD_TRACK_USAGE")
          );
        },
        { searchExports: true },
      );
      if (!Array.isArray(found))
        throw new Error("Discord playback discovery failed.");
      const actions = [...new Set(found.filter(callable))];
      if (actions.length !== 1)
        throw new Error(
          "Could not identify one compatible Discord playback action.",
        );
      actions[0](sound, channelId, [
        "rtc panel",
        "soundboard button",
        "soundboard popout",
      ]);
      this.update({
        status:
          "Playback requested. Ask someone in voice whether they heard it.",
      });
    } catch (error) {
      const known = [
        "Join a server voice channel first.",
        "The current voice channel's server is unavailable.",
        "Discord's mute state is unavailable.",
        "Unmute and undeafen before testing playback.",
        "Select an available sound from the current voice server.",
        "Discord module search is unavailable.",
        "Discord playback discovery failed.",
        "Could not identify one compatible Discord playback action.",
      ];
      this.update({
        status:
          error instanceof Error && known.includes(error.message)
            ? error.message
            : "Discord could not start playback.",
      });
    }
  };

  enableShortcut = (): void => {
    if (!this.active || this.registration) return;
    try {
      const modules = record(record(this.native)?.nativeModules);
      if (!callable(modules?.requireModule))
        throw new Error("Native keyboard is unavailable.");
      const utils = record(
        modules.requireModule.call(modules, "discord_utils"),
      );
      if (
        !callable(utils?.inputEventRegister) ||
        !callable(utils?.inputEventUnregister)
      )
        throw new Error("Native keyboard is unavailable.");
      const id = this.randomId();
      const result = utils.inputEventRegister(
        id,
        [
          [0, 162, 1],
          [0, 164, 1],
          [0, 120, 1],
        ],
        (down: unknown) => {
          if (
            (down === true || down === 1) &&
            this.active &&
            this.registration?.id === id
          )
            this.update({
              shortcutPresses: this.snapshot.shortcutPresses + 1,
              status: "Shortcut received. This test does not play a sound.",
            });
        },
        { focused: true, blurred: true, keydown: true, keyup: false },
      );
      if (result === false) throw new Error("Discord rejected the shortcut.");
      this.registration = { utils, id };
      this.update({
        shortcutActive: true,
        shortcutPresses: 0,
        status:
          "Shortcut requested. Press Ctrl+Alt+F9 to check whether it fires.",
      });
    } catch {
      this.update({
        status:
          "Could not register the test shortcut. It may be unavailable or unsupported.",
      });
    }
  };

  disableShortcut = (): void => {
    const registration = this.registration;
    if (!registration) return;
    this.registration = undefined;
    try {
      if (!callable(registration.utils.inputEventUnregister))
        throw new Error("Shortcut cleanup unavailable");
      call(registration.utils, "inputEventUnregister", registration.id);
      this.update({
        shortcutActive: false,
        status: "Test shortcut unregistered.",
      });
    } catch {
      this.update({
        shortcutActive: false,
        status: "Shortcut cleanup failed. Restart Discord to clear it.",
      });
    }
  };

  stop(): void {
    this.active = false;
    this.disableShortcut();
    this.listeners.clear();
  }
}
