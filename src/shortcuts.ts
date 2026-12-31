export type Shortcut = {
  code: string;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  ctrlRight?: boolean;
  altRight?: boolean;
  shiftRight?: boolean;
  metaRight?: boolean;
};
type KeyEvent = {
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
};

const CODES: Record<string, number> = {
  Backspace: 8,
  Tab: 9,
  Enter: 13,
  NumpadEnter: 13,
  Pause: 19,
  CapsLock: 20,
  Space: 32,
  PageUp: 33,
  PageDown: 34,
  End: 35,
  Home: 36,
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
  PrintScreen: 44,
  Insert: 45,
  Delete: 46,
  ContextMenu: 93,
  NumpadMultiply: 106,
  NumpadAdd: 107,
  NumpadSubtract: 109,
  NumpadDecimal: 110,
  NumpadDivide: 111,
  NumLock: 144,
  ScrollLock: 145,
  Semicolon: 186,
  Equal: 187,
  Comma: 188,
  Minus: 189,
  Period: 190,
  Slash: 191,
  Backquote: 192,
  BracketLeft: 219,
  Backslash: 220,
  BracketRight: 221,
  Quote: 222,
  IntlBackslash: 226,
};

export function keyCode(code: string): number | undefined {
  if (/^Key[A-Z]$/.test(code)) return code.charCodeAt(3);
  if (/^Digit[0-9]$/.test(code)) return code.charCodeAt(5);
  if (/^Numpad[0-9]$/.test(code)) return 96 + Number(code.slice(6));
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return 111 + Number(code.slice(1));
  return CODES[code];
}

export function fromKeyEvent(
  event: KeyEvent,
  rightModifiers: ReadonlySet<string> = new Set(),
): Shortcut | null {
  if (keyCode(event.code) === undefined) return null;
  return {
    code: event.code,
    ctrl: event.ctrlKey,
    alt: event.altKey,
    shift: event.shiftKey,
    meta: event.metaKey,
    ...(event.ctrlKey && rightModifiers.has("ControlRight")
      ? { ctrlRight: true }
      : {}),
    ...(event.altKey && rightModifiers.has("AltRight")
      ? { altRight: true }
      : {}),
    ...(event.shiftKey && rightModifiers.has("ShiftRight")
      ? { shiftRight: true }
      : {}),
    ...(event.metaKey && rightModifiers.has("MetaRight")
      ? { metaRight: true }
      : {}),
  };
}

export function shortcutId(shortcut: Shortcut): string {
  return [
    shortcut.ctrl ? (shortcut.ctrlRight ? "CR" : "C") : "",
    shortcut.alt ? (shortcut.altRight ? "AR" : "A") : "",
    shortcut.shift ? (shortcut.shiftRight ? "SR" : "S") : "",
    shortcut.meta ? (shortcut.metaRight ? "MR" : "M") : "",
    keyCode(shortcut.code),
  ].join(":");
}

export function shortcutLabel(shortcut: Shortcut): string {
  const code = shortcut.code
    .replace(/^Key/, "")
    .replace(/^Digit/, "")
    .replace(/^Numpad/, "Num ");
  return [
    shortcut.ctrl && (shortcut.ctrlRight ? "Right Ctrl" : "Ctrl"),
    shortcut.alt && (shortcut.altRight ? "Right Alt" : "Alt"),
    shortcut.shift && (shortcut.shiftRight ? "Right Shift" : "Shift"),
    shortcut.meta && (shortcut.metaRight ? "Right Win" : "Win"),
    code,
  ]
    .filter(Boolean)
    .join(" + ");
}

export function nativeKeys(shortcut: Shortcut): number[][] {
  const code = keyCode(shortcut.code);
  if (code === undefined) throw new Error("This key is not supported.");
  return [
    ...(shortcut.ctrl ? [[0, shortcut.ctrlRight ? 163 : 162, 1]] : []),
    ...(shortcut.alt ? [[0, shortcut.altRight ? 165 : 164, 1]] : []),
    ...(shortcut.shift ? [[0, shortcut.shiftRight ? 161 : 160, 1]] : []),
    ...(shortcut.meta ? [[0, shortcut.metaRight ? 92 : 91, 1]] : []),
    [0, code, 1],
  ];
}
