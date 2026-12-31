import type * as React from "react";
import type { Api, BdApiConstructor } from "./api.ts";
import { SoundBoard } from "./board.ts";
import { createBoardUi, BOARD_CSS } from "./board-ui.ts";
import { PopoutHost } from "./popout.ts";

const NAME = "DiscordSoundboard";
const WINDOW_KEY = "DISCORD_SOUND_BOARD";

export class DiscordSoundboard {
  private api: Api;
  private host?: PopoutHost;
  private board?: SoundBoard;
  private render?: (component: unknown) => React.ReactNode;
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
    try {
      const board = new SoundBoard(
        this.bd.Webpack,
        window.DiscordNative,
        this.api,
        document,
        this.error,
        () => {
          const value = new Uint32Array(1);
          crypto.getRandomValues(value);
          return 0x40000000 + (value[0] % 0x3fffffff);
        },
      );
      const host = new PopoutHost(
        this.bd.Webpack,
        document,
        BOARD_CSS,
        this.error,
        () => {},
        WINDOW_KEY,
        "Discord soundboard",
      );
      this.board = board;
      this.host = host;
      this.render = createBoardUi(
        this.bd.React,
        board,
        host,
        WINDOW_KEY,
        () => {
          this.error(
            "render",
            "The soundboard window could not render. Retry from plugin settings.",
          );
          queueMicrotask(() => host.close("render-error"));
        },
      );
      board.start();
      this.open();
    } catch {
      this.error(
        "start",
        "The soundboard could not start. Disable it, then retry after Discord loads.",
      );
      this.stop();
    }
  }

  private open = (): void => {
    if (this.active && this.host && this.render)
      this.host.open(this.render, false);
  };

  stop(): void {
    this.active = false;
    this.host?.reset();
    this.board?.stop();
    this.host = undefined;
    this.board = undefined;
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
        "Soundboard layouts are saved separately for each voice server. Shortcuts stay active while the window is closed.",
      ),
      h("button", { type: "button", onClick: this.open }, "Open soundboard"),
      h(
        "button",
        {
          type: "button",
          onClick: () => {
            this.host?.reset();
            this.board?.retry();
            this.open();
          },
        },
        "Retry connection",
      ),
    );
  }
}
