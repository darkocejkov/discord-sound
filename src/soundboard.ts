import { call, callable, record } from "./api.ts";
import type { Webpack } from "./api.ts";

export type Sound = {
  id: string;
  name: string;
  emoji: string | null;
  available: boolean;
};

export function voiceContext(
  webpack: Webpack,
): { channelId: string; guildId: string } | null {
  const rtc = webpack.getStore("RTCConnectionStore");
  const channels = webpack.getStore("ChannelStore");
  if (!callable(rtc?.getChannelId) || !callable(channels?.getChannel))
    throw new Error("Discord's voice channel information is unavailable.");
  const channelId = call(rtc, "getChannelId");
  if (channelId === null || channelId === undefined) return null;
  if (typeof channelId !== "string" || !channelId)
    throw new Error("Discord's voice channel information is unavailable.");
  const channel = record(call(channels, "getChannel", channelId));
  const guildId = channel?.guild_id ?? call(channel, "getGuildId");
  if (typeof guildId !== "string" || !guildId)
    throw new Error("Join a server voice channel to use the soundboard.");
  return { channelId, guildId };
}

export function serverSounds(
  webpack: Webpack,
  guildId: string,
): Sound[] | null {
  const store = webpack.getStore("SoundboardStore");
  if (!callable(store?.getSoundsForGuild))
    throw new Error("Discord's soundboard store is unavailable.");
  const sounds = call(store, "getSoundsForGuild", guildId);
  if (sounds === null || sounds === undefined) return null;
  if (!Array.isArray(sounds))
    throw new Error("Discord returned an unexpected sound list.");
  return sounds.map((item): Sound => {
    const sound = record(item);
    if (
      typeof sound?.soundId !== "string" ||
      typeof sound.name !== "string" ||
      typeof sound.available !== "boolean"
    )
      throw new Error("Discord returned an unexpected sound list.");
    return {
      id: sound.soundId,
      name: sound.name,
      emoji:
        typeof sound.emojiName === "string" && sound.emojiName
          ? sound.emojiName
          : null,
      available: sound.available,
    };
  });
}

export function playServerSound(
  webpack: Webpack,
  guildId: string,
  soundId: string,
): void {
  const context = voiceContext(webpack);
  if (!context || context.guildId !== guildId)
    throw new Error(
      "The voice server changed. Reconnect before playing this sound.",
    );
  const media = webpack.getStore("MediaEngineStore");
  if (!callable(media?.isSelfMute) || !callable(media?.isSelfDeaf))
    throw new Error("Discord's mute state is unavailable.");
  if (
    call(media, "isSelfMute") !== false ||
    call(media, "isSelfDeaf") !== false
  )
    throw new Error("Unmute and undeafen before playing a sound.");
  const store = webpack.getStore("SoundboardStore");
  if (!callable(store?.getSoundsForGuild))
    throw new Error("Discord's soundboard store is unavailable.");
  const sounds = call(store, "getSoundsForGuild", guildId);
  const sound = Array.isArray(sounds)
    ? sounds.find((value) => record(value)?.soundId === soundId)
    : undefined;
  if (!record(sound) || record(sound)?.available !== true)
    throw new Error("This sound is no longer available on the current server.");
  if (!webpack.getModules)
    throw new Error("Discord module search is unavailable.");
  const found = webpack.getModules(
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
      "Discord's playback action is unavailable. Open Discord's soundboard and retry.",
    );
  actions[0](sound, context.channelId, [
    "rtc panel",
    "soundboard button",
    "soundboard popout",
  ]);
}
