"use client";

import { useState } from "react";

const kept = new Map<string, unknown>();

/** Like useState, but the value is still there after visiting another page. A fresh load starts again. */
export function useKept<T>(key: string, first: T): [T, (value: T) => void] {
  const [value, setValue] = useState(() => (kept.has(key) ? (kept.get(key) as T) : first));
  return [value, (next) => { kept.set(key, next); setValue(next); }];
}
