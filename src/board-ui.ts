import type * as React from "react";
import { padKey } from "./layout.ts";
import { fromKeyEvent, shortcutLabel } from "./shortcuts.ts";
import type { SoundBoard } from "./board.ts";
import type { PopoutHost } from "./popout.ts";

export const BOARD_CSS = `
html, body { margin: 0; height: 100%; background: var(--dvw-background, #18212e); color: var(--dvw-ink, #edf2f3); font: 14px/1.45 var(--dvw-font, "Segoe UI", sans-serif); color-scheme: var(--dvw-color-scheme, dark); }
* { box-sizing: border-box; }
.board-shell { height: 100vh; display: flex; flex-direction: column; min-width: 0; }
.board-header { -webkit-app-region: drag; display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 14px 18px; border-bottom: 1px solid var(--dvw-line, #3c5260); }
.board-header h1 { font-size: 19px; line-height: 1.15; margin: 0; letter-spacing: -.02em; }
.board-server { color: var(--dvw-quiet, #a9bac5); margin: 3px 0 0; font-size: 12px; }
.board-shell button, .board-shell select, .board-shell input { font: inherit; -webkit-app-region: no-drag; }
.board-shell button { cursor: pointer; }
.board-shell button:disabled, .board-shell select:disabled { cursor: not-allowed; opacity: .5; }
.board-shell :focus-visible { outline: 2px solid #8bd1c8; outline-offset: 3px; }
.board-action { border: 1px solid var(--dvw-line, #526a76); background: var(--dvw-surface, #293a48); color: var(--dvw-ink, #edf2f3); border-radius: 6px; padding: 6px 10px; }
.board-action:hover:not(:disabled) { background: var(--dvw-hover, #3a5260); }
.board-body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(270px, 1fr) minmax(190px, 230px); }
.board-main, .sound-bank { min-width: 0; overflow: auto; padding: 16px 18px; }
.sound-bank { border-left: 1px solid var(--dvw-line, #3c5260); background: var(--dvw-surface, #22313d); }
.board-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 12px; }
.board-heading h2 { font-size: 15px; margin: 0; }
.board-hint { color: var(--dvw-quiet, #a9bac5); font-size: 12px; margin: 0 0 12px; }
.board-size { display: flex; align-items: center; gap: 6px; color: var(--dvw-quiet, #a9bac5); white-space: nowrap; font-size: 12px; }
.board-size select, .sound-search { border: 1px solid var(--dvw-line, #526a76); border-radius: 6px; background: var(--dvw-background, #18212e); color: var(--dvw-ink, #edf2f3); padding: 5px 8px; }
.sound-search { width: 100%; margin-bottom: 10px; }
.pad-grid { display: grid; gap: 8px; align-items: start; }
.pad-cell { min-width: 0; position: relative; }
.pad-play { width: 100%; aspect-ratio: 1; min-height: 56px; padding: 8px; display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 4px; background: var(--dvw-surface, #293a48); color: var(--dvw-ink, #edf2f3); border: 1px solid var(--dvw-line, #526a76); border-bottom: 3px solid #508b89; border-radius: 9px; text-align: center; overflow: hidden; }
.pad-play:hover:not(:disabled), .pad-play[data-target="true"] { border-color: #8bd1c8; background: var(--dvw-hover, #344c56); }
.pad-play[data-empty="true"] { border-style: dashed; border-bottom-width: 1px; color: var(--dvw-quiet, #a9bac5); }
.pad-play[data-missing="true"] { border-bottom-color: #d99a68; }
.pad-emoji { font-size: clamp(16px, 3vw, 25px); line-height: 1; }
.pad-name { width: 100%; overflow: hidden; text-overflow: ellipsis; font-weight: 650; font-size: 12px; line-height: 1.2; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
.pad-controls { display: flex; gap: 4px; margin-top: 5px; }
.pad-key, .pad-clear { min-width: 0; border: 0; border-radius: 5px; color: var(--dvw-quiet, #a9bac5); background: var(--dvw-surface, #293a48); font-size: 11px !important; padding: 4px 5px; }
.pad-key { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pad-clear { flex: none; }
.pad-recorder { min-width: 0; width: 100%; border: 1px solid #8bd1c8; background: var(--dvw-background, #18212e); color: var(--dvw-ink, #edf2f3); border-radius: 5px; padding: 4px; font-size: 11px !important; }
.sound-list { display: flex; flex-direction: column; gap: 5px; }
.sound-item { width: 100%; text-align: left; display: flex; align-items: center; gap: 8px; border: 1px solid transparent; border-radius: 6px; padding: 8px; background: transparent; color: var(--dvw-ink, #edf2f3); }
.sound-item:hover:not(:disabled), .sound-item[aria-pressed="true"] { background: var(--dvw-hover, #3a5260); border-color: #7ab7b2; }
.sound-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.board-footer { border-top: 1px solid var(--dvw-line, #3c5260); padding: 8px 18px; font-size: 12px; color: var(--dvw-quiet, #a9bac5); }
.board-footer p { margin: 0; }
.board-warning { color: var(--dvw-warning, #f0bf7a); }
@media (max-width: 540px) { .board-body { grid-template-columns: 1fr; overflow: auto; } .board-main, .sound-bank { overflow: visible; } .sound-bank { border-left: 0; border-top: 1px solid var(--dvw-line, #3c5260); } }
@media (prefers-reduced-motion: reduce) { * { scroll-behavior: auto !important; } }
`;

const DRAG_TYPE = "application/x-discord-soundboard-id";

export function createBoardUi(
  react: typeof React,
  board: SoundBoard,
  host: PopoutHost,
  windowKey: string,
  onCrash: () => void,
) {
  const h = react.createElement;

  function Panel() {
    const root = react.useRef<HTMLDivElement>(null);
    const rightModifiers = react.useRef(new Set<string>());
    const snapshot = react.useSyncExternalStore(
      board.subscribe,
      board.getSnapshot,
    );
    const [selectedSound, setSelectedSound] = react.useState<string | null>(
      null,
    );
    const [search, setSearch] = react.useState("");
    react.useLayoutEffect(() => {
      if (root.current) {
        host.attachDocument(root.current.ownerDocument);
        board.setWidgetDocument(root.current.ownerDocument);
      }
      return () => {
        board.setWidgetDocument(undefined);
        if (board.getSnapshot().recording) board.recordShortcut(null);
      };
    }, []);
    react.useEffect(() => {
      setSelectedSound(null);
      setSearch("");
    }, [snapshot.guildId]);
    const canEdit = snapshot.editable && snapshot.guildId !== null;
    const soundsById = new Map(
      (snapshot.sounds ?? []).map((sound) => [sound.id, sound]),
    );
    const visibleSounds = (snapshot.sounds ?? []).filter((sound) =>
      sound.name
        .toLocaleLowerCase()
        .includes(search.trim().toLocaleLowerCase()),
    );
    const pads: React.ReactNode[] = [];

    for (let row = 0; row < snapshot.layout.size; row++) {
      for (let col = 0; col < snapshot.layout.size; col++) {
        const key = padKey(row, col);
        const pad = snapshot.layout.pads[key];
        const sound = pad?.soundId ? soundsById.get(pad.soundId) : undefined;
        const missing =
          !!pad?.soundId &&
          snapshot.sounds !== null &&
          (!sound || !sound.available);
        const label =
          sound?.name ??
          (pad?.soundId
            ? snapshot.sounds === null
              ? "Sound not loaded"
              : "Sound unavailable"
            : "Empty pad");
        const description = `Row ${row + 1}, column ${col + 1}: ${label}`;
        const recording = snapshot.recording === key;
        const keyLabel = pad?.shortcut
          ? shortcutLabel(pad.shortcut)
          : "Set key";
        const assign = (id: string) => {
          if (board.assign(key, id)) setSelectedSound(null);
        };
        pads.push(
          h(
            "div",
            { className: "pad-cell", key },
            h(
              "button",
              {
                type: "button",
                className: "pad-play",
                disabled: !canEdit,
                "data-empty": !pad?.soundId,
                "data-missing": missing,
                "data-target": !!selectedSound,
                "aria-label": selectedSound
                  ? `Assign selected sound to ${description}`
                  : pad?.soundId
                    ? `Play ${description}`
                    : description,
                onClick: () =>
                  selectedSound ? assign(selectedSound) : board.play(key),
                onDragOver: (event: React.DragEvent<HTMLButtonElement>) => {
                  if (
                    canEdit &&
                    Array.from(event.dataTransfer.types).includes(DRAG_TYPE)
                  )
                    event.preventDefault();
                },
                onDrop: (event: React.DragEvent<HTMLButtonElement>) => {
                  event.preventDefault();
                  const id = event.dataTransfer.getData(DRAG_TYPE);
                  if (id && canEdit) assign(id);
                },
              },
              h(
                "span",
                { className: "pad-emoji", "aria-hidden": true },
                sound?.emoji ?? (pad?.soundId ? "♪" : "+"),
              ),
              h("span", { className: "pad-name" }, label),
            ),
            h(
              "div",
              { className: "pad-controls" },
              recording
                ? h("input", {
                    className: "pad-recorder",
                    type: "text",
                    readOnly: true,
                    autoFocus: true,
                    placeholder: "Press keys",
                    "aria-label": `Record shortcut for ${description}`,
                    onBlur: () => board.recordShortcut(null),
                    onKeyUp: (event: React.KeyboardEvent<HTMLInputElement>) => {
                      rightModifiers.current.delete(event.code);
                    },
                    onKeyDown: (
                      event: React.KeyboardEvent<HTMLInputElement>,
                    ) => {
                      event.preventDefault();
                      event.stopPropagation();
                      if (event.repeat) return;
                      if (event.code === "Escape") {
                        board.recordShortcut(null);
                        return;
                      }
                      if (
                        /^(Control|Alt|Shift|Meta)(Left|Right)$/.test(
                          event.code,
                        )
                      ) {
                        if (event.code.endsWith("Right"))
                          rightModifiers.current.add(event.code);
                        return;
                      }
                      const shortcut = fromKeyEvent(
                        event,
                        rightModifiers.current,
                      );
                      if (shortcut) board.setShortcut(key, shortcut);
                      else board.unsupportedShortcut();
                    },
                  })
                : h(
                    "button",
                    {
                      type: "button",
                      className: "pad-key",
                      disabled: !canEdit,
                      onClick: () => {
                        rightModifiers.current.clear();
                        board.recordShortcut(key);
                      },
                      title: keyLabel,
                      "aria-label": `Set shortcut for ${description}: ${keyLabel}`,
                    },
                    keyLabel,
                  ),
              pad?.shortcut
                ? h(
                    "button",
                    {
                      type: "button",
                      className: "pad-clear",
                      disabled: !canEdit,
                      onMouseDown: (
                        event: React.MouseEvent<HTMLButtonElement>,
                      ) => {
                        if (recording) event.preventDefault();
                      },
                      onClick: () => board.setShortcut(key, null),
                      "aria-label": `Clear shortcut for ${description}`,
                      title: "Clear shortcut",
                    },
                    "×",
                  )
                : null,
              pad?.soundId
                ? h(
                    "button",
                    {
                      type: "button",
                      className: "pad-clear",
                      disabled: !canEdit,
                      onClick: () => board.clearSound(key),
                      "aria-label": `Remove sound from ${description}`,
                      title: "Remove sound",
                    },
                    "−",
                  )
                : null,
            ),
          ),
        );
      }
    }

    return h(
      "div",
      { className: "board-shell", ref: root },
      h(
        "header",
        { className: "board-header" },
        h(
          "div",
          null,
          h("h1", null, "Soundboard"),
          h(
            "p",
            { className: "board-server" },
            snapshot.guildName ??
              (snapshot.guildId
                ? "Current voice server"
                : "Not in a server voice channel"),
          ),
        ),
        h(
          "button",
          {
            type: "button",
            className: "board-action",
            onClick: () => host.close(),
          },
          "Close",
        ),
      ),
      h(
        "div",
        { className: "board-body" },
        h(
          "main",
          { className: "board-main" },
          h(
            "div",
            { className: "board-heading" },
            h("h2", null, "Pads"),
            h(
              "label",
              { className: "board-size" },
              "Grid",
              h(
                "select",
                {
                  value: snapshot.layout.size,
                  disabled: !canEdit,
                  onChange: (event: React.ChangeEvent<HTMLSelectElement>) =>
                    board.resize(Number(event.currentTarget.value)),
                  "aria-label": "Grid size",
                },
                ...Array.from({ length: 8 }, (_, index) =>
                  h(
                    "option",
                    { value: index + 1, key: index },
                    `${index + 1} × ${index + 1}`,
                  ),
                ),
              ),
            ),
          ),
          h(
            "p",
            { className: "board-hint" },
            selectedSound
              ? "Choose a pad to assign the selected sound. Select the sound again to cancel."
              : "Drag a sound onto a pad, or select a sound then a pad. Select a filled pad to play.",
          ),
          h(
            "div",
            {
              className: "pad-grid",
              style: {
                gridTemplateColumns: `repeat(${snapshot.layout.size}, minmax(72px, 1fr))`,
              },
              "aria-label": "Sound pads",
            },
            ...pads,
          ),
        ),
        h(
          "aside",
          { className: "sound-bank", "aria-label": "Server sounds" },
          h(
            "div",
            { className: "board-heading" },
            h("h2", null, "Server sounds"),
            h(
              "button",
              {
                type: "button",
                className: "board-action",
                onClick: board.retry,
              },
              "Refresh",
            ),
          ),
          h("input", {
            className: "sound-search",
            type: "search",
            placeholder: "Find a sound",
            value: search,
            onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
              setSearch(event.currentTarget.value),
            "aria-label": "Find a sound",
          }),
          snapshot.sounds === null
            ? h(
                "p",
                { className: "board-hint" },
                "Open Discord's soundboard, then refresh.",
              )
            : visibleSounds.length === 0
              ? h(
                  "p",
                  { className: "board-hint" },
                  search
                    ? "No sounds match your search."
                    : "No server sounds are available.",
                )
              : h(
                  "div",
                  { className: "sound-list" },
                  ...visibleSounds.map((sound) =>
                    h(
                      "button",
                      {
                        key: sound.id,
                        type: "button",
                        className: "sound-item",
                        disabled: !canEdit || !sound.available,
                        draggable: canEdit && sound.available,
                        "aria-pressed": selectedSound === sound.id,
                        title: sound.available
                          ? "Drag onto a pad or select to assign"
                          : "Unavailable in Discord",
                        onDragStart: (
                          event: React.DragEvent<HTMLButtonElement>,
                        ) => {
                          event.dataTransfer.effectAllowed = "copy";
                          event.dataTransfer.setData(DRAG_TYPE, sound.id);
                        },
                        onClick: () =>
                          setSelectedSound(
                            selectedSound === sound.id ? null : sound.id,
                          ),
                      },
                      h("span", { "aria-hidden": true }, sound.emoji ?? "♪"),
                      h("span", { className: "sound-name" }, sound.name),
                      !sound.available ? h("span", null, "Unavailable") : null,
                    ),
                  ),
                ),
        ),
      ),
      h(
        "footer",
        { className: "board-footer", "aria-live": "polite" },
        h("p", null, snapshot.status),
        ...snapshot.warnings.map((warning) =>
          h("p", { className: "board-warning", key: warning }, warning),
        ),
        h(
          "p",
          null,
          "Shortcuts are global. They may also be used by other apps; single keys can fire while typing elsewhere.",
        ),
      ),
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
      onCrash();
    }
    render() {
      return this.state.failed
        ? h(
            "p",
            null,
            "The soundboard could not render. Retry from plugin settings.",
          )
        : this.props.children;
    }
  }
  return (component: unknown) =>
    h(
      Boundary,
      null,
      h(
        component as React.ElementType,
        { windowKey, withTitleBar: false, title: "Soundboard" },
        h(Panel),
      ),
    );
}
