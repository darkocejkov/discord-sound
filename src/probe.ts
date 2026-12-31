import { callable, record } from "./api.ts";
import type { Webpack } from "./api.ts";

const MARKERS = {
  oldPlaybackSignature: [".SOUNDBOARD),", "__OVERLAY__,"],
  oldFetchSignature: [
    "OVERLAY_SOUNDBOARD_SOUNDS_FETCH_REQUEST",
    "EXPRESSION_PICKER_SOUNDBOARD_SOUNDS_LOADED",
  ],
  localPlaybackDispatch: ["GUILD_SOUNDBOARD_SOUND_PLAY_LOCALLY"],
  soundboardPlaybackAction: ["SEND_SOUNDBOARD_SOUND", "SOUNDBOARD_TRACK_USAGE"],
  soundboardPlaybackUsage: ["SOUNDBOARD_TRACK_USAGE", "__OVERLAY__"],
  soundboardSendRoute: ["send-soundboard-sound"],
  soundboardFetchRequest: ["OVERLAY_SOUNDBOARD_SOUNDS_FETCH_REQUEST"],
  soundboardLoaded: ["EXPRESSION_PICKER_SOUNDBOARD_SOUNDS_LOADED"],
} as const;

const STORES = {
  SoundboardStore: [
    "getSounds",
    "getSoundsForGuild",
    "getSoundById",
    "hasFetchedAllSounds",
  ],
  RTCConnectionStore: ["getChannelId"],
  VoiceStateStore: ["getCurrentClientVoiceChannelId"],
  MediaEngineStore: ["isSelfMute", "isSelfDeaf"],
  ChannelStore: ["getChannel"],
} as const;

type ProbeStatus = "present" | "missing" | "error";

export function collectProbe(
  webpack: Webpack,
  native: unknown,
  betterDiscordVersion: string,
) {
  const stores: Record<
    string,
    { status: ProbeStatus; methods: Record<string, ProbeStatus> }
  > = {};
  for (const [name, methods] of Object.entries(STORES)) {
    let store: ReturnType<typeof record>;
    let status: ProbeStatus = "missing";
    try {
      store = record(webpack.getStore(name));
      status = store ? "present" : "missing";
    } catch {
      status = "error";
    }
    const result: Record<string, ProbeStatus> = {};
    for (const method of methods) {
      try {
        result[method] = callable(store?.[method]) ? "present" : "missing";
      } catch {
        result[method] = "error";
      }
    }
    stores[name] = { status, methods: result };
  }

  const markers: Record<
    string,
    {
      status: "ok" | "unavailable" | "error";
      count: number | null;
      arities: number[];
      candidates: {
        module: string | null;
        export: string | null;
        arity: number;
      }[];
    }
  > = {};
  for (const [name, terms] of Object.entries(MARKERS)) {
    if (!webpack.getModules) {
      markers[name] = {
        status: "unavailable",
        count: null,
        arities: [],
        candidates: [],
      };
      continue;
    }
    try {
      const ids = new Map<unknown, string>();
      const matches = webpack.getModules(
        (value, _module, id) => {
          if (!callable(value)) return false;
          const source = Function.prototype.toString.call(value);
          const matched = terms.every((term) => source.includes(term));
          if (matched && (typeof id === "string" || typeof id === "number")) {
            const text = String(id);
            if (/^\d{1,12}$/.test(text)) ids.set(value, text);
          }
          return matched;
        },
        { searchExports: true, withKey: true },
      );
      if (!Array.isArray(matches)) throw new Error("Invalid search result");
      const candidates = new Map<
        unknown,
        { module: string | null; export: string | null; arity: number }
      >();
      for (const match of matches) {
        const owner = Array.isArray(match) ? record(match[0]) : undefined;
        const key = Array.isArray(match) ? match[1] : undefined;
        const value = typeof key === "string" ? owner?.[key] : match;
        if (!callable(value)) continue;
        candidates.set(value, {
          module: ids.get(value) ?? null,
          export:
            typeof key === "string" && /^[A-Za-z0-9_$]{1,32}$/.test(key)
              ? key
              : null,
          arity: value.length,
        });
      }
      const values = [...candidates.values()];
      markers[name] = {
        status: "ok",
        count: values.length,
        arities: [...new Set(values.map((value) => value.arity))].sort(
          (a, b) => a - b,
        ),
        candidates: values.slice(0, 20),
      };
    } catch {
      markers[name] = {
        status: "error",
        count: null,
        arities: [],
        candidates: [],
      };
    }
  }

  let nativeStatus: ProbeStatus = "missing";
  const nativeMethods: Record<string, ProbeStatus> = {};
  const names = [
    "inputEventRegister",
    "inputEventUnregister",
    "inputCaptureRegisterElement",
  ];
  try {
    const nativeModules = record(record(native)?.nativeModules);
    const requireModule = nativeModules?.requireModule;
    if (callable(requireModule)) {
      const utils = record(requireModule.call(nativeModules, "discord_utils"));
      nativeStatus = utils ? "present" : "missing";
      for (const name of names) {
        nativeMethods[name] = callable(utils?.[name]) ? "present" : "missing";
      }
    }
  } catch {
    nativeStatus = "error";
  }
  for (const name of names) nativeMethods[name] ??= "missing";

  return {
    probeVersion: "0.1.1",
    betterDiscordVersion,
    stores,
    nativeKeyboard: { status: nativeStatus, methods: nativeMethods },
    markers,
    notes: [
      "Only loaded module exports are searched; open the soundboard and run again.",
      "A marker match is a candidate, not proof it is safe or usable.",
      "No sound data, account names, server/channel/user IDs, key presses, source code, tokens, or exception messages are collected.",
    ],
  };
}
