import type * as React from "react";

export type UnknownRecord = Record<string, unknown>;
export type Store = UnknownRecord;
export type Filter = (value: unknown) => boolean;

export interface Webpack {
  getStore(name: string): Store | undefined;
  getModule(filter: Filter, options?: UnknownRecord): unknown;
  getModules?(
    filter: (value: unknown, module?: unknown, id?: unknown) => boolean,
    options?: UnknownRecord,
  ): unknown;
  getBulkKeyed?(queries: UnknownRecord): unknown;
  Filters?: {
    bySource(...searches: (string | RegExp)[]): Filter;
  };
}

export interface Api {
  Data: { load(key: string): unknown; save(key: string, value: unknown): void };
  Logger: {
    error(...args: unknown[]): void;
    info(...args: unknown[]): void;
  };
  UI: {
    showToast(message: string, options?: UnknownRecord): void;
    alert(title: string, content: React.ReactNode): void;
  };
}

export interface BdApiConstructor {
  new (name: string): Api;
  React: typeof React;
  Webpack: Webpack;
  version?: string;
}

declare global {
  const BdApi: BdApiConstructor;
  const __VERSION__: string;
}

export function record(value: unknown): UnknownRecord | undefined {
  return value !== null && typeof value === "object"
    ? (value as UnknownRecord)
    : undefined;
}

export function callable(
  value: unknown,
): value is (...args: unknown[]) => unknown {
  return typeof value === "function";
}

export function call(
  object: UnknownRecord | undefined,
  key: string,
  ...args: unknown[]
): unknown {
  const method = object?.[key];
  return callable(method) ? method.apply(object, args) : undefined;
}

export function bool(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

export function text(value: unknown): string | null {
  return typeof value === "string" && value.length ? value : null;
}

export type Report = (code: string, message: string) => void;
