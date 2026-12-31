import type * as React from "react";
import type { Api, BdApiConstructor } from "./api.ts";
import { PopoutHost, WINDOW_KEY } from "./popout.ts";
import { collectProbe } from "./probe.ts";

const NAME = "DiscordSoundRecon";
const CSS = `
html, body { margin: 0; background: var(--dvw-background, #17212b); color: var(--dvw-ink, #e6edf2); font: 14px/1.5 var(--dvw-font, "Segoe UI", sans-serif); }
.recon { box-sizing: border-box; padding: 18px; height: 100vh; display: flex; flex-direction: column; gap: 12px; }
.recon header { -webkit-app-region: drag; display: flex; justify-content: space-between; align-items: center; }
.recon h1 { margin: 0; font-size: 19px; }
.recon button, .recon textarea { -webkit-app-region: no-drag; font: inherit; }
.recon button { padding: 7px 12px; background: #35556a; color: white; border: 1px solid #6f8795; border-radius: 6px; cursor: pointer; }
.recon .buttons { display: flex; gap: 8px; flex-wrap: wrap; }
.recon p { margin: 0; }
.recon textarea { box-sizing: border-box; flex: 1; min-height: 120px; width: 100%; padding: 10px; resize: none; background: var(--dvw-surface, #202f3b); color: var(--dvw-ink, #e6edf2); border: 1px solid #708694; border-radius: 6px; font: 12px/1.4 Consolas, monospace; }
`;

export class DiscordSoundRecon {
  private api: Api;
  private host?: PopoutHost;
  private render?: (component: unknown) => React.ReactNode;
  private active = false;
  private report = "";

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

  private runProbe = (): string => {
    this.report = JSON.stringify(
      collectProbe(
        this.bd.Webpack,
        window.DiscordNative,
        this.bd.version ?? "unknown",
      ),
      null,
      2,
    );
    return this.report;
  };

  start(): void {
    if (this.active) return;
    this.active = true;
    this.host = new PopoutHost(this.bd.Webpack, document, CSS, this.error);
    const host = this.host;
    const react = this.bd.React;
    const h = react.createElement;
    const initialReport = this.report;
    const runProbe = this.runProbe;
    const reportError = this.error;

    function Panel() {
      const root = react.useRef<HTMLDivElement>(null);
      const area = react.useRef<HTMLTextAreaElement>(null);
      const [report, setReport] = react.useState(initialReport);
      const [status, setStatus] = react.useState(
        "Open Discord's soundboard, then run the probe.",
      );
      react.useLayoutEffect(() => {
        if (root.current) host.attachDocument(root.current.ownerDocument);
      }, []);
      async function copy() {
        try {
          const clipboard =
            area.current?.ownerDocument.defaultView?.navigator.clipboard;
          if (!clipboard) throw new Error("Clipboard unavailable");
          await clipboard.writeText(report);
          setStatus("Report copied. Review it before sharing.");
        } catch {
          setStatus("Copy failed. Select the report and use Ctrl+A, Ctrl+C.");
          area.current?.focus();
          area.current?.select();
        }
      }
      return h(
        "div",
        { ref: root, className: "recon" },
        h(
          "header",
          null,
          h("h1", null, "Soundboard compatibility"),
          h("button", { onClick: () => host.close(), type: "button" }, "Close"),
        ),
        h(
          "p",
          null,
          "Read-only: checks loaded interfaces. Does not play sounds or record shortcuts.",
        ),
        h(
          "div",
          { className: "buttons" },
          h(
            "button",
            {
              type: "button",
              onClick: () => {
                setReport(runProbe());
                setStatus("Probe complete. Review the report before sharing.");
              },
            },
            "Run probe",
          ),
          h(
            "button",
            {
              type: "button",
              disabled: !report,
              onClick: () => {
                void copy();
              },
            },
            "Copy report",
          ),
        ),
        h("p", { role: "status" }, status),
        h("textarea", {
          ref: area,
          readOnly: true,
          spellCheck: false,
          value: report,
          "aria-label": "Compatibility report",
        }),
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
        reportError(
          "render",
          "The recon window could not render. Retry from plugin settings.",
        );
        queueMicrotask(() => host.close("render-error"));
      }
      render() {
        return this.state.failed
          ? h("p", null, "The recon window could not render.")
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
            title: "Soundboard recon",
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
    this.host?.reset();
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
        "Open Discord's soundboard first. The probe reports interface availability only.",
      ),
      h("button", { type: "button", onClick: this.open }, "Open recon window"),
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
        {
          type: "button",
          onClick: () =>
            this.api.UI.alert(
              "Soundboard recon",
              h("textarea", {
                readOnly: true,
                value: this.runProbe(),
                rows: 20,
                style: { width: "100%" },
                "aria-label": "Compatibility report",
              }),
            ),
        },
        "Run probe in Discord",
      ),
    );
  }
}

declare global {
  interface Window {
    DiscordNative?: unknown;
  }
}
