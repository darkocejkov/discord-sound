import type * as React from "react";
import type { Api, BdApiConstructor } from "./api.ts";
import { LiveTest } from "./live-test.ts";
import { PopoutHost } from "./popout.ts";

const NAME = "DiscordSoundTest";
const WINDOW_KEY = "DISCORD_SOUND_TEST";
const CSS = `
html, body { margin: 0; background: var(--dvw-background, #17212b); color: var(--dvw-ink, #e6edf2); font: 14px/1.5 var(--dvw-font, "Segoe UI", sans-serif); }
.test { box-sizing: border-box; padding: 18px; height: 100vh; display: flex; flex-direction: column; gap: 12px; }
.test header { -webkit-app-region: drag; display: flex; align-items: center; justify-content: space-between; }
.test h1 { margin: 0; font-size: 19px; }
.test button, .test select { -webkit-app-region: no-drag; font: inherit; }
.test button, .test select { padding: 7px 12px; background: #35556a; color: white; border: 1px solid #6f8795; border-radius: 6px; }
.test button { cursor: pointer; }
.test button:disabled { opacity: .5; cursor: default; }
.test section { padding: 12px; border: 1px solid #6f8795; border-radius: 8px; }
.test p { margin: 6px 0; }
.test select { width: 100%; margin: 8px 0; }
`;

export class DiscordSoundTest {
  private api: Api;
  private host?: PopoutHost;
  private test?: LiveTest;
  private render?: (component: unknown) => React.ReactNode;
  private unsubscribe?: () => void;
  private active = false;

  constructor(
    _meta?: unknown,
    private bd: BdApiConstructor = BdApi,
  ) {
    this.api = new bd(NAME);
  }

  private error = (code: string, message: string): void => {
    this.api.Logger.error(code, message);
    this.api.UI.showToast(`${NAME}: ${message}`, {
      type: "error",
      timeout: 8000,
    });
  };

  start(): void {
    if (this.active) return;
    this.active = true;
    const host = new PopoutHost(
      this.bd.Webpack,
      document,
      CSS,
      this.error,
      () => {},
      WINDOW_KEY,
      "Discord soundboard live test",
    );
    const test = new LiveTest(this.bd.Webpack, window.DiscordNative, () => {
      const value = new Uint32Array(1);
      crypto.getRandomValues(value);
      return 0x40000000 + (value[0] % 0x3fffffff);
    });
    this.host = host;
    this.test = test;
    this.unsubscribe = host.subscribe(() => {
      if (
        host.getSnapshot().phase === "closed" ||
        host.getSnapshot().phase === "error"
      )
        test.disableShortcut();
    });
    const react = this.bd.React;
    const h = react.createElement;
    const reportError = this.error;

    function Panel() {
      const root = react.useRef<HTMLDivElement>(null);
      const snapshot = react.useSyncExternalStore(
        test.subscribe,
        test.getSnapshot,
      );
      react.useLayoutEffect(() => {
        if (root.current) host.attachDocument(root.current.ownerDocument);
      }, []);
      return h(
        "div",
        { ref: root, className: "test" },
        h(
          "header",
          null,
          h("h1", null, "Soundboard live test"),
          h("button", { type: "button", onClick: () => host.close() }, "Close"),
        ),
        h(
          "p",
          null,
          "Temporary test only. No sound plays until you click Play; the shortcut test does not play audio.",
        ),
        h(
          "section",
          null,
          h("strong", null, "1. Playback"),
          h(
            "p",
            null,
            "Join a voice channel, open Discord's soundboard, then refresh.",
          ),
          h(
            "button",
            { type: "button", onClick: test.refresh },
            "Refresh server sounds",
          ),
          h(
            "select",
            {
              value: snapshot.selected,
              onChange: (event: React.ChangeEvent<HTMLSelectElement>) =>
                test.select(event.currentTarget.value),
              "aria-label": "Sound to test",
            },
            h("option", { value: "" }, "Select a sound"),
            ...snapshot.sounds.map((sound) =>
              h("option", { key: sound.id, value: sound.id }, sound.name),
            ),
          ),
          h(
            "button",
            {
              type: "button",
              disabled: !snapshot.selected,
              onClick: test.play,
            },
            "Play selected sound in voice",
          ),
        ),
        h(
          "section",
          null,
          h("strong", null, "2. Global shortcut"),
          h(
            "p",
            null,
            "Temporarily listens for Ctrl+Alt+F9. This can conflict with another shortcut.",
          ),
          h(
            "button",
            {
              type: "button",
              onClick: snapshot.shortcutActive
                ? test.disableShortcut
                : test.enableShortcut,
            },
            snapshot.shortcutActive
              ? "Stop shortcut test"
              : "Enable shortcut test",
          ),
          h("p", null, `Presses detected: ${snapshot.shortcutPresses}`),
        ),
        h("p", { role: "status" }, snapshot.status),
      );
    }

    class Boundary extends react.Component<
      { children?: React.ReactNode },
      { failed: boolean }
    > {
      state = { failed: false };
      static getDerivedStateFromError() {
        return { failed: true };
      }
      componentDidCatch() {
        reportError("render", "The live test window could not render.");
        queueMicrotask(() => host.close("render-error"));
      }
      render() {
        return this.state.failed
          ? h("p", null, "The live test window could not render.")
          : this.props.children;
      }
    }
    this.render = (component) =>
      h(
        Boundary,
        null,
        h(
          component as React.ElementType,
          {
            windowKey: WINDOW_KEY,
            withTitleBar: false,
            title: "Soundboard live test",
          },
          h(Panel),
        ),
      );
    this.open();
  }

  private open = (): void => {
    if (this.active && this.host && this.render)
      this.host.open(this.render, false);
  };

  stop(): void {
    this.active = false;
    this.test?.stop();
    this.unsubscribe?.();
    this.host?.reset();
    this.test = undefined;
    this.unsubscribe = undefined;
    this.host = undefined;
    this.render = undefined;
  }

  getSettingsPanel() {
    const h = this.bd.React.createElement;
    return h(
      "section",
      null,
      h(
        "p",
        null,
        "Playback and shortcut test. Nothing is saved; disabling the plugin removes its shortcut.",
      ),
      h("button", { type: "button", onClick: this.open }, "Open test window"),
      h(
        "button",
        {
          type: "button",
          onClick: () => {
            this.host?.reset();
            this.open();
          },
        },
        "Retry window",
      ),
      h(
        "button",
        { type: "button", onClick: () => this.test?.disableShortcut() },
        "Stop shortcut test",
      ),
    );
  }
}
