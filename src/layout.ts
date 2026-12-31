import { record } from "./api.ts";
import { keyCode, shortcutId } from "./shortcuts.ts";
import type { Shortcut } from "./shortcuts.ts";

export const MAX_SIZE = 8;
export const DEFAULT_SIZE = 3;
export type Pad = { soundId: string | null; shortcut: Shortcut | null };
export type Layout = { size: number; pads: Record<string, Pad> };
export type SavedLayouts = { version: 1; servers: Record<string, Layout> };

export function emptyLayouts(): SavedLayouts {
  return { version: 1, servers: {} };
}

export function defaultLayout(): Layout {
  return { size: DEFAULT_SIZE, pads: {} };
}

export function padKey(row: number, col: number): string {
  return `${row}:${col}`;
}

export function visiblePad(key: string, size: number): boolean {
  if (!/^[0-7]:[0-7]$/.test(key)) return false;
  const [row, col] = key.split(":").map(Number);
  return (
    Number.isInteger(row) &&
    Number.isInteger(col) &&
    row >= 0 &&
    col >= 0 &&
    row < size &&
    col < size
  );
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!record(value) && !Array.isArray(value);
}
function knownKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

export function readLayouts(value: unknown): SavedLayouts {
  if (value === undefined || value === null) return emptyLayouts();
  if (
    !isObject(value) ||
    !knownKeys(value, ["version", "servers"]) ||
    value.version !== 1 ||
    !isObject(value.servers)
  )
    throw new Error(
      "Saved layouts are invalid or from a newer version; they were not changed.",
    );
  const servers: Record<string, Layout> = {};
  for (const [guildId, rawLayout] of Object.entries(value.servers)) {
    if (
      !/^\d{1,32}$/.test(guildId) ||
      !isObject(rawLayout) ||
      !knownKeys(rawLayout, ["size", "pads"]) ||
      !Number.isInteger(rawLayout.size) ||
      typeof rawLayout.size !== "number" ||
      rawLayout.size < 1 ||
      rawLayout.size > MAX_SIZE ||
      !isObject(rawLayout.pads)
    )
      throw new Error(
        "Saved layouts are invalid or from a newer version; they were not changed.",
      );
    const pads: Record<string, Pad> = {};
    const shortcuts = new Set<string>();
    for (const [key, rawPad] of Object.entries(rawLayout.pads)) {
      if (
        !/^[0-7]:[0-7]$/.test(key) ||
        !isObject(rawPad) ||
        !knownKeys(rawPad, ["soundId", "shortcut"]) ||
        !(
          rawPad.soundId === null ||
          (typeof rawPad.soundId === "string" && rawPad.soundId.length > 0)
        )
      )
        throw new Error(
          "Saved layouts are invalid or from a newer version; they were not changed.",
        );
      let shortcut: Shortcut | null = null;
      if (rawPad.shortcut !== null) {
        const raw = rawPad.shortcut;
        if (
          !isObject(raw) ||
          !knownKeys(raw, [
            "code",
            "ctrl",
            "alt",
            "shift",
            "meta",
            "ctrlRight",
            "altRight",
            "shiftRight",
            "metaRight",
          ]) ||
          typeof raw.code !== "string" ||
          keyCode(raw.code) === undefined ||
          typeof raw.ctrl !== "boolean" ||
          typeof raw.alt !== "boolean" ||
          typeof raw.shift !== "boolean" ||
          typeof raw.meta !== "boolean" ||
          ["ctrlRight", "altRight", "shiftRight", "metaRight"].some(
            (key) => raw[key] !== undefined && typeof raw[key] !== "boolean",
          )
        )
          throw new Error(
            "Saved layouts are invalid or from a newer version; they were not changed.",
          );
        shortcut = {
          code: raw.code,
          ctrl: raw.ctrl,
          alt: raw.alt,
          shift: raw.shift,
          meta: raw.meta,
          ...(raw.ctrlRight === true ? { ctrlRight: true } : {}),
          ...(raw.altRight === true ? { altRight: true } : {}),
          ...(raw.shiftRight === true ? { shiftRight: true } : {}),
          ...(raw.metaRight === true ? { metaRight: true } : {}),
        };
        const id = shortcutId(shortcut);
        if (shortcuts.has(id))
          throw new Error(
            "Saved layouts contain duplicate shortcuts; they were not changed.",
          );
        shortcuts.add(id);
      }
      pads[key] = { soundId: rawPad.soundId, shortcut };
    }
    servers[guildId] = { size: rawLayout.size, pads };
  }
  return { version: 1, servers };
}
