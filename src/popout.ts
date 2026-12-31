import { bool, call, callable, record } from "./api.ts";
import type { Report, Store, UnknownRecord, Webpack } from "./api.ts";
import type { ReactNode } from "react";
import { ThemeSync } from "./theme.ts";

export const WINDOW_KEY = "DISCORD_SOUND_RECON";
const ACTION_PATTERNS = {
  open: /type:\s*["']POPOUT_WINDOW_OPEN["']/,
  close: /type:\s*["']POPOUT_WINDOW_CLOSE["']/,
  setAlwaysOnTop: /type:\s*["']POPOUT_WINDOW_SET_ALWAYS_ON_TOP["']/,
};

interface PopoutModules {
  actions: UnknownRecord;
  component: unknown;
  store: Store;
  native?: UnknownRecord;
}

class CompatibilityError extends Error {}

type CloseReason =
  | "requested"
  | "reopen"
  | "reset"
  | "render-error"
  | "timeout"
  | "setup-error"
  | "open-error";

type LifecycleEvent =
  | "open-requested"
  | "modules-resolved"
  | "window-found"
  | "document-styled"
  | "beforeunload"
  | "pagehide"
  | "unload-ignored-window-open"
  | "native-closed"
  | "store-closed"
  | "window-error"
  | `close:${CloseReason}`;

export interface WindowSnapshot {
  phase: "closed" | "opening" | "open" | "error";
  pinned: boolean | null;
  canPin: boolean;
  message: string | null;
}

function source(value: unknown): string {
  return callable(value) ? Function.prototype.toString.call(value) : "";
}

export function isPopoutComponent(value: unknown): boolean {
  const object = record(value);
  const body = source(object?.render ?? object?.type ?? value);
  return body.includes("guestWindow") && body.includes("windowKey");
}

function browserWindow(value: unknown): Window | undefined {
  const object = record(value);
  return object &&
    record(object.document) &&
    callable(object.addEventListener) &&
    callable(object.removeEventListener) &&
    callable(object.close) &&
    callable(object.focus)
    ? (value as Window)
    : undefined;
}

export class PopoutHost {
  private modules?: PopoutModules;
  private target?: Window;
  private poll?: ReturnType<typeof setTimeout>;
  private unloadCheck?: ReturnType<typeof setTimeout>;
  private storeCleanup?: () => void;
  private windowCleanup?: () => void;
  private styles = new Map<Document, HTMLStyleElement>();
  private themes = new Map<Document, ThemeSync>();
  private themeEnabled = true;
  private listeners = new Set<() => void>();
  private generation = 0;
  private startedAt = Date.now();
  private events: { event: LifecycleEvent; elapsedMs: number }[] = [];
  private state: WindowSnapshot = {
    phase: "closed",
    pinned: null,
    canPin: false,
    message: null,
  };

  constructor(
    private webpack: Webpack,
    private mainDocument: Document,
    private css: string,
    private report: Report,
    private trace: (event: LifecycleEvent) => void = () => {},
    private windowKey = WINDOW_KEY,
    private title = "Discord soundboard recon",
  ) {}

  getSnapshot = (): WindowSnapshot => this.state;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private update(patch: Partial<WindowSnapshot>): void {
    const next = { ...this.state, ...patch };
    if (JSON.stringify(next) === JSON.stringify(this.state)) return;
    this.state = next;
    for (const listener of this.listeners) listener();
  }

  private recordEvent(event: LifecycleEvent): void {
    this.events.push({ event, elapsedMs: Date.now() - this.startedAt });
    if (this.events.length > 40) this.events.shift();
    this.trace(event);
  }

  private resolve(): PopoutModules {
    if (this.modules) return this.modules;
    const { Filters: filters } = this.webpack;
    if (!filters || !this.webpack.getBulkKeyed) {
      throw new CompatibilityError(
        "This BetterDiscord build lacks the required module-discovery API. Update BetterDiscord, then retry.",
      );
    }
    const matches = record(
      this.webpack.getBulkKeyed({
        PopoutActions: {
          filter: filters.bySource(ACTION_PATTERNS.open, ACTION_PATTERNS.close),
          searchDefault: false,
          map: Object.fromEntries(
            Object.entries(ACTION_PATTERNS).map(([name, pattern]) => [
              name,
              (value: unknown) => pattern.test(source(value)),
            ]),
          ),
        },
        PopoutWindow: { filter: isPopoutComponent, searchExports: true },
        Native: {
          filter: (value: unknown) =>
            source(record(value)?.setAlwaysOnTop).includes(
              "window.setAlwaysOnTop",
            ),
        },
      }),
    );
    const actions = record(matches?.PopoutActions);
    const component = matches?.PopoutWindow;
    const store = this.webpack.getStore("PopoutWindowStore");
    if (
      !actions ||
      !callable(actions.open) ||
      !callable(actions.close) ||
      !isPopoutComponent(component) ||
      !callable(store?.getWindow) ||
      !callable(store?.getWindowOpen)
    ) {
      throw new CompatibilityError(
        "Discord's desktop popout modules are not available. Open Discord's built-in call popout once, then use Retry connection. If that fails, this Discord build needs a new adapter.",
      );
    }
    this.modules = {
      actions,
      component,
      store,
      native: record(matches?.Native),
    };
    this.recordEvent("modules-resolved");
    return this.modules;
  }

  open(render: (component: unknown) => ReactNode, alwaysOnTop: boolean): void {
    this.recordEvent("open-requested");
    if (this.state.phase === "opening") return;
    if (this.state.phase === "open" && this.target && !this.target.closed) {
      try {
        this.target.focus();
      } catch {
        this.fail(
          "window-focus",
          "The widget could not be focused. Close it and retry.",
        );
      }
      return;
    }
    this.close("reopen");
    try {
      const modules = this.resolve();
      if (call(modules.store, "getWindowOpen", this.windowKey) === true)
        call(modules.actions, "close", this.windowKey);
      this.update({
        phase: "opening",
        message: null,
        canPin:
          callable(modules.actions.setAlwaysOnTop) ||
          callable(modules.native?.setAlwaysOnTop),
      });
      if (
        callable(modules.store.addChangeListener) &&
        callable(modules.store.removeChangeListener)
      ) {
        const listener = () => this.syncWindowState();
        call(modules.store, "addChangeListener", listener);
        this.storeCleanup = () => {
          call(modules.store, "removeChangeListener", listener);
        };
      }
      call(
        modules.actions,
        "open",
        this.windowKey,
        () => render(modules.component),
        {
          width: 620,
          height: 640,
          defaultAlwaysOnTop: alwaysOnTop,
        },
      );
      const generation = this.generation;
      this.waitForWindow(generation, 0, alwaysOnTop);
    } catch (error) {
      this.close("open-error");
      this.fail(
        "window-open",
        error instanceof CompatibilityError
          ? error.message
          : "Discord could not open the widget. Open diagnostics and use Retry connection.",
      );
    }
  }

  private waitForWindow(
    generation: number,
    attempt: number,
    pin: boolean,
  ): void {
    if (generation !== this.generation || !this.modules) return;
    try {
      const target = browserWindow(
        call(this.modules.store, "getWindow", this.windowKey),
      );
      if (target && !target.closed) {
        if (target.document === this.mainDocument)
          throw new Error(
            "Discord returned the main window instead of a popout.",
          );
        this.target = target;
        this.recordEvent("window-found");
        const onUnload = (event: Event) => {
          this.recordEvent(
            event.type === "pagehide" ? "pagehide" : "beforeunload",
          );
          clearTimeout(this.unloadCheck);
          // Unloading a startup document is not the same as closing its window.
          this.unloadCheck = setTimeout(() => {
            this.unloadCheck = undefined;
            if (
              generation !== this.generation ||
              !this.modules ||
              this.target !== target
            )
              return;
            try {
              if (
                target.closed ||
                call(this.modules.store, "getWindowOpen", this.windowKey) ===
                  false
              ) {
                this.finishClosed("native-closed");
              } else {
                this.recordEvent("unload-ignored-window-open");
              }
            } catch {
              this.fail(
                "window-unload-state",
                "Discord's popout state could not be checked after a document unloaded. Open diagnostics and retry.",
              );
            }
          }, 0);
        };
        target.addEventListener("pagehide", onUnload);
        target.addEventListener("beforeunload", onUnload);
        this.windowCleanup = () => {
          target.removeEventListener("pagehide", onUnload);
          target.removeEventListener("beforeunload", onUnload);
        };
        this.update({ phase: "open" });
        if (this.state.canPin) this.setPinned(pin);
        this.syncWindowState();
        return;
      }
      if (attempt >= 49) {
        this.close("timeout");
        this.fail(
          "window-timeout",
          "Discord did not expose a desktop window within 5 seconds. Open its built-in call popout once, then Retry connection.",
        );
        return;
      }
      this.poll = setTimeout(
        () => this.waitForWindow(generation, attempt + 1, pin),
        100,
      );
    } catch {
      this.close("setup-error");
      this.fail(
        "window-setup",
        "The desktop window could not be initialized. Open diagnostics and retry.",
      );
    }
  }

  attachDocument(doc: Document): void {
    if (doc === this.mainDocument) {
      throw new Error(
        "The widget must render inside a separate Discord popout.",
      );
    }
    if (this.styles.has(doc)) return;
    const style = doc.createElement("style");
    style.dataset.soundRecon = "true";
    style.textContent = this.css;
    doc.head.appendChild(style);
    this.styles.set(doc, style);
    this.applyTheme(doc);
    doc.title = this.title;
    this.recordEvent("document-styled");
  }

  setThemeEnabled(enabled: boolean): void {
    this.themeEnabled = enabled;
    for (const doc of this.styles.keys()) this.applyTheme(doc);
  }

  private applyTheme(doc: Document): void {
    this.themes.get(doc)?.stop();
    this.themes.delete(doc);
    if (!this.themeEnabled) return;
    const theme = new ThemeSync(this.mainDocument, doc, this.report);
    this.themes.set(doc, theme);
    theme.start();
  }

  private finishClosed(event: "native-closed" | "store-closed"): void {
    this.recordEvent(event);
    this.cleanup();
    this.update({
      phase: "closed",
      pinned: null,
      canPin: false,
      message: null,
    });
  }

  private syncWindowState(): void {
    if (!this.modules || this.state.phase !== "open") return;
    try {
      if (call(this.modules.store, "getWindowOpen", this.windowKey) === false) {
        this.finishClosed("store-closed");
        return;
      }
      this.update({
        pinned: bool(
          call(this.modules.store, "getIsAlwaysOnTop", this.windowKey),
        ),
      });
    } catch {
      this.fail(
        "window-state",
        "Discord's window state could not be read. Close the widget and retry.",
      );
    }
  }

  setPinned(value: boolean): boolean {
    if (!this.modules || this.state.phase !== "open" || !this.state.canPin)
      return false;
    try {
      const provider = callable(this.modules.actions.setAlwaysOnTop)
        ? this.modules.actions
        : this.modules.native;
      call(provider, "setAlwaysOnTop", this.windowKey, value);
      this.syncWindowState();
      return true;
    } catch {
      this.fail(
        "window-pin",
        "Discord rejected the pin change. The saved pin preference was not changed.",
      );
      return false;
    }
  }

  private fail(code: string, message: string): void {
    this.recordEvent("window-error");
    this.update({ message });
    if (!this.target && this.state.phase !== "opening")
      this.update({ phase: "error" });
    this.report(code, message);
  }

  private cleanup(): void {
    this.generation++;
    clearTimeout(this.poll);
    this.poll = undefined;
    clearTimeout(this.unloadCheck);
    this.unloadCheck = undefined;
    const cleanups = [this.storeCleanup, this.windowCleanup];
    this.storeCleanup = undefined;
    this.windowCleanup = undefined;
    for (const cleanup of cleanups) {
      try {
        cleanup?.();
      } catch {
        this.report(
          "window-cleanup",
          "A window listener could not be removed. Reload Discord before enabling the plugin again.",
        );
      }
    }
    for (const style of this.styles.values()) style.remove();
    for (const theme of this.themes.values()) theme.stop();
    this.themes.clear();
    this.styles.clear();
    this.target = undefined;
  }

  close(reason: CloseReason = "requested"): void {
    const target = this.target;
    const shouldClose =
      this.state.phase === "open" || this.state.phase === "opening";
    if (shouldClose) this.recordEvent(`close:${reason}`);
    this.cleanup();
    this.update({
      phase: "closed",
      pinned: null,
      canPin: false,
      message: null,
    });
    if (!shouldClose) return;
    try {
      call(this.modules?.actions, "close", this.windowKey);
    } catch {
      this.report(
        "window-close",
        "Discord's popout close action failed; attempting to close the owned window directly.",
      );
    } finally {
      if (target && !target.closed) {
        try {
          target.close();
        } catch {
          this.report(
            "window-close-native",
            "The widget could not close. Close its window manually.",
          );
        }
      }
    }
  }

  reset(): void {
    this.close("reset");
    this.modules = undefined;
  }

  diagnostics(): UnknownRecord {
    return {
      ...this.state,
      modulesResolved: !!this.modules,
      styledDocuments: this.styles.size,
      nativeWindowFound: !!this.target,
      followDiscordTheme: this.themeEnabled,
      events: this.events.map((event) => ({ ...event })),
    };
  }
}
