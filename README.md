# Discord soundboard

`dist\DiscordSoundboard.plugin.js` is the soundboard plugin. It opens a separate Discord-managed window with a square pad grid and a bank of sounds from your current **voice server**.

![Demo soundboard with a grid of sound pads, shortcuts, and a server sound bank](assets/screenshot.png)

*Demo rendered with fictional server and sound data.*

## Install

1. Disable the temporary **DiscordSoundTest** and **DiscordSoundRecon** plugins.
2. In Discord, open **User Settings > BetterDiscord > Plugins > Open Plugins Folder**. Copy `dist\DiscordSoundboard.plugin.js` there and enable **DiscordSoundboard**.
3. Join a server voice channel. If sounds are not loaded, open Discord's soundboard once and use **Refresh** in the plugin window.

## Use

- Drag a server sound onto a pad, or select a sound in the bank and then select a pad. Selecting a filled pad without a selected bank sound requests playback in voice.
- Use **Set key** under a pad and press a key or combination. Escape cancels. The **×** removes a shortcut; **−** removes a sound but keeps its shortcut.
- Change **Grid** from 1×1 to 8×8. Layouts are saved per voice server. Shrinking keeps hidden pads, but their shortcuts do not run until the pads are visible again.
- Shortcuts are global on Windows and remain active when the window is closed. They stop when the plugin is disabled or you leave the server voice call. Use **Open soundboard** in the plugin settings to reopen the window.

Shortcuts may conflict with Discord or other applications; Discord's native interface does not reliably report all conflicts. Single-key shortcuts can trigger while typing in other applications. Avoid keys used elsewhere, and disable the plugin if a shortcut behaves unexpectedly. Unsupported keys are reported while recording.

Only the current voice server's sounds can be assigned. Playback requires Discord's normal soundboard permissions and an active voice connection. The plugin reports a playback *request*, not proof that other participants heard it; Discord controls permissions and cooldowns. Sound lists come from Discord's loaded store, and names are not saved to the layout.

The playback and native shortcut mechanisms were individually verified in your Discord client. The combined grid plugin still requires a live test. Discord updates can break its internal interfaces. BetterDiscord is unsupported by Discord, and client modifications carry compatibility and account-policy risk.

## Recon tool

This is a read-only BetterDiscord compatibility probe, not a soundboard or keybinding plugin. Its separate window is adapted from the local DiscordVoiceWidget project. Discord and BetterDiscord must remain running.

## Run the recon

1. Disable the incompatible `ShortcutPlaySoundboard` test plugin in BetterDiscord.
2. In Discord, open **User Settings > BetterDiscord > Plugins > Open Plugins Folder**. Copy `dist\DiscordSoundRecon.plugin.js` into that folder. Enable **DiscordSoundRecon**. It should open a separate window.
3. Join a server voice channel, open Discord's own soundboard, then return to the recon window and click **Run probe**.
4. Click **Copy report**, review it, and share it. If copying fails, select the text and use Ctrl+A, Ctrl+C. Disable the recon plugin when finished.

The report includes only BetterDiscord version, fixed interface names, presence/error flags, candidate counts, internal webpack module/export identifiers, and function argument counts. It does not collect sound or account details, server/channel/user identifiers, source code, key presses, exception messages, or credentials. Searches cover only loaded modules. Matches are candidates, not proof that playback or global keybinds will work.

If the separate window fails to open, open Discord's own call popout once and use **Retry window** in this plugin's settings. Alternatively select **Run probe in Discord** in the settings and copy the displayed report manually. If enabling the plugin itself fails, report the error rather than sharing a full developer console log.

This plugin does not fetch sound lists, send audio, register keybinds, capture keyboard input, or access tokens. It does inspect Discord's loaded module exports and requests the native `discord_utils` interface to check which methods exist.

## Temporary live test

`dist\DiscordSoundTest.plugin.js` is a separate, temporary plugin. It displays the current voice server's already-loaded sounds and provides an explicit button that requests playback in the voice channel. It also optionally registers Ctrl+Alt+F9 to count presses; that shortcut does not play audio. The shortcut can conflict with existing shortcuts and native registration does not prove that it will fire.

Disable the recon plugin, install and enable DiscordSoundTest, join a voice channel, open Discord's soundboard, and select **Refresh server sounds**. Select a sound and click **Play selected sound in voice**. Ask another participant whether they heard it: a playback request or local audio alone is not proof of delivery.

For the separate shortcut test, click **Enable shortcut test**, press Ctrl+Alt+F9 with Discord focused, then switch to another application and press it again. The count in the test window should increase each time. Click **Stop shortcut test**, close the window, or disable the plugin to unregister it. If cleanup reports failure, restart Discord. Nothing is saved.

## Development

With Node.js 24+, run `npm ci` and `npm run check`. Outputs include `dist\DiscordSoundboard.plugin.js`, `dist\DiscordSoundRecon.plugin.js`, and `dist\DiscordSoundTest.plugin.js`. Tests use simulated Discord modules and windows.
