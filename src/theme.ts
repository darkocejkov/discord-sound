import type { Report } from "./api.ts";

const TOKENS: Record<string, string[]> = {
  background: ["--background-base-lowest", "--background-primary"],
  surface: ["--background-base-lower", "--background-secondary"],
  ink: ["--text-default", "--text-normal"],
  quiet: ["--text-muted"],
  line: ["--border-subtle", "--background-modifier-accent"],
  hover: ["--background-modifier-hover"],
  signal: ["--text-positive", "--status-positive"],
  warning: ["--text-warning", "--status-warning"],
  blocked: ["--text-danger", "--status-danger"],
  font: ["--font-primary"],
};

export class ThemeSync {
  private observer?: MutationObserver;
  private timer?: ReturnType<typeof setTimeout>;
  private originals = new Map<string, { value: string; priority: string }>();

  constructor(
    private source: Document,
    private target: Document,
    private report: Report,
  ) {}

  start(): void {
    this.stop();
    if (this.source === this.target) {
      this.report(
        "theme-target",
        "Theme sync requires the widget's separate document.",
      );
      return;
    }
    try {
      const view = this.source.defaultView;
      if (!view) throw new Error("Source window unavailable");
      this.observer = new view.MutationObserver(() => this.schedule());
      const roots = [
        this.source.documentElement,
        this.source.body,
        this.source.getElementById("app-mount"),
      ];
      for (const root of roots) {
        if (root)
          this.observer.observe(root, {
            attributes: true,
            attributeFilter: ["class", "style"],
            childList: true,
          });
      }
      for (const root of this.source.querySelectorAll("head, bd-head")) {
        this.observer.observe(root, {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true,
          attributeFilter: ["href", "media", "disabled", "class", "style"],
        });
      }
      this.source.addEventListener("load", this.onLoad, true);
      this.sync();
    } catch {
      this.stop();
      this.report(
        "theme-sync",
        "Discord's theme could not be read. The widget will use its built-in colours. Toggle Follow Discord theme to retry.",
      );
    }
  }

  private schedule = (): void => {
    if (!this.observer || this.timer !== undefined) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.sync();
    }, 50);
  };

  private onLoad = (event: Event): void => {
    const view = this.source.defaultView;
    if (view && event.target instanceof view.HTMLLinkElement) this.schedule();
  };

  private set(key: string, value: string): void {
    const style = this.target.documentElement.style;
    if (!this.originals.has(key))
      this.originals.set(key, {
        value: style.getPropertyValue(key),
        priority: style.getPropertyPriority(key),
      });
    if (value) style.setProperty(key, value);
    else style.removeProperty(key);
  }

  private sync(): void {
    try {
      const view = this.source.defaultView;
      if (!view) throw new Error("Source window unavailable");
      const roots = [
        this.source.getElementById("app-mount"),
        this.source.body,
        this.source.documentElement,
      ].filter((element) => element !== null);
      const styles = roots.map((element) => view.getComputedStyle(element));
      for (const [token, candidates] of Object.entries(TOKENS)) {
        let value = "";
        for (const style of styles) {
          value =
            candidates
              .map((candidate) => style.getPropertyValue(candidate).trim())
              .find(Boolean) ?? "";
          if (value) break;
        }
        this.set(`--dvw-${token}`, value);
      }
      const scheme = styles
        .map((style) => style.colorScheme)
        .find((value) => value === "light" || value === "dark");
      this.set(
        "--dvw-color-scheme",
        scheme ??
          (roots.some((element) => element.classList.contains("theme-light"))
            ? "light"
            : "dark"),
      );
    } catch {
      this.stop();
      this.report(
        "theme-sync",
        "Discord's theme could not be read. The widget will use its built-in colours. Toggle Follow Discord theme to retry.",
      );
    }
  }

  stop(): void {
    this.observer?.disconnect();
    this.observer = undefined;
    this.source.removeEventListener("load", this.onLoad, true);
    clearTimeout(this.timer);
    this.timer = undefined;
    const style = this.target.documentElement.style;
    for (const [key, original] of this.originals) {
      if (original.value)
        style.setProperty(key, original.value, original.priority);
      else style.removeProperty(key);
    }
    this.originals.clear();
  }
}
