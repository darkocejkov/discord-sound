import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";

const { version } = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
);
await build({
  entryPoints: ["src/entry.cjs"],
  outfile: "dist/DiscordSoundRecon.plugin.js",
  bundle: true,
  platform: "browser",
  format: "cjs",
  target: "es2022",
  legalComments: "inline",
  banner: {
    js: `/**
 * @name DiscordSoundRecon
 * @author darkocejkov
 * @version ${version}
 * @description Read-only soundboard compatibility probe.
 */
// Popout integration adapted from DiscordVoiceWidget and Snusene's MiniChat.
// https://github.com/Snusene/BetterDiscordPlugins/blob/481cb38f510b39a768d78ec1c43bcfdda258735b/MiniChat/MiniChat.plugin.js`,
  },
});
const commonjs = { exports: {} };
runInNewContext(
  await readFile(
    new URL("../dist/DiscordSoundRecon.plugin.js", import.meta.url),
    "utf8",
  ),
  { module: commonjs, exports: commonjs.exports },
  { timeout: 1000 },
);
assert.equal(typeof commonjs.exports, "function");
assert.equal(typeof commonjs.exports.prototype.start, "function");
assert.equal(typeof commonjs.exports.prototype.stop, "function");
console.log("Built dist\\DiscordSoundRecon.plugin.js");

await build({
  entryPoints: ["src/live-entry.cjs"],
  outfile: "dist/DiscordSoundTest.plugin.js",
  bundle: true,
  platform: "browser",
  format: "cjs",
  target: "es2022",
  legalComments: "inline",
  banner: {
    js: `/**
 * @name DiscordSoundTest
 * @author darkocejkov
 * @version ${version}
 * @description Temporary soundboard playback and shortcut test.
 */
// Popout integration adapted from DiscordVoiceWidget and Snusene's MiniChat.
// https://github.com/Snusene/BetterDiscordPlugins/blob/481cb38f510b39a768d78ec1c43bcfdda258735b/MiniChat/MiniChat.plugin.js`,
  },
});
const live = { exports: {} };
runInNewContext(
  await readFile(
    new URL("../dist/DiscordSoundTest.plugin.js", import.meta.url),
    "utf8",
  ),
  { module: live, exports: live.exports },
  { timeout: 1000 },
);
assert.equal(typeof live.exports, "function");
assert.equal(typeof live.exports.prototype.start, "function");
assert.equal(typeof live.exports.prototype.stop, "function");
console.log("Built dist\\DiscordSoundTest.plugin.js");

await build({
  entryPoints: ["src/board-entry.cjs"],
  outfile: "dist/DiscordSoundboard.plugin.js",
  bundle: true,
  platform: "browser",
  format: "cjs",
  target: "es2022",
  legalComments: "inline",
  banner: {
    js: `/**
 * @name DiscordSoundboard
 * @author darkocejkov
 * @version ${version}
 * @description A server soundboard with a popout pad grid and global shortcuts.
 */
// Popout integration adapted from DiscordVoiceWidget and Snusene's MiniChat.
// https://github.com/Snusene/BetterDiscordPlugins/blob/481cb38f510b39a768d78ec1c43bcfdda258735b/MiniChat/MiniChat.plugin.js`,
  },
});
const board = { exports: {} };
runInNewContext(
  await readFile(
    new URL("../dist/DiscordSoundboard.plugin.js", import.meta.url),
    "utf8",
  ),
  { module: board, exports: board.exports },
  { timeout: 1000 },
);
assert.equal(typeof board.exports, "function");
assert.equal(typeof board.exports.prototype.start, "function");
assert.equal(typeof board.exports.prototype.stop, "function");
console.log("Built dist\\DiscordSoundboard.plugin.js");
