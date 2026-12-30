"use client";

import { useMemo, useSyncExternalStore } from "react";
import { isDemo } from "@/lib/config";
import { DEMO_PEOPLE, NEWCOMER, VENDORS } from "@/lib/demo/people";
import { DEMO_DEPARTMENTS } from "@/lib/demo/seed";
import { shortAddress } from "@/lib/stellar/address";

/**
 * Names for addresses and departments. The contract only stores addresses and numbers, and the
 * API has no place for names either, so they are kept in this browser and seen by nobody else.
 */
interface Labels {
  addresses: Record<string, string>;
  /** Treasury id, then department number. */
  departments: Record<string, Record<number, string>>;
}

const KEY = "stellarsafe:labels";
const EMPTY: Labels = { addresses: {}, departments: {} };
const DEMO: Labels = {
  addresses: Object.fromEntries([
    ...DEMO_PEOPLE.map((p) => [p.address, p.name]),
    ...[...Object.values(VENDORS), NEWCOMER].map((v) => [v.address, v.label]),
  ]),
  departments: DEMO_DEPARTMENTS,
};

let raw: string | null = null;
let current = EMPTY;
const listeners = new Set<() => void>();

function read(): Labels {
  const saved = window.localStorage.getItem(KEY);
  if (saved !== raw) {
    raw = saved;
    try {
      current = { ...EMPTY, ...(JSON.parse(saved ?? "{}") as Partial<Labels>) };
    } catch {
      current = EMPTY;
    }
  }
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function save(next: Labels) {
  window.localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

function withName(names: Record<string, string>, key: string, name: string) {
  const next = { ...names, [key]: name.trim() };
  if (!name.trim()) delete next[key];
  return next;
}

/** Names an address. An empty name removes it. */
export function setAddressLabel(address: string, name: string) {
  save({ ...read(), addresses: withName(read().addresses, address, name) });
}

export function setDepartmentLabel(treasuryId: string, department: number, name: string) {
  const { departments } = read();
  const names = withName(departments[treasuryId] ?? {}, String(department), name);
  save({ ...read(), departments: { ...departments, [treasuryId]: names } });
}

export interface Names {
  /** The address's name, or a shortened address. */
  address(address: string): string;
  /** The name only if there is one. */
  known(address: string): string | undefined;
  department(department: number): string;
}

export function makeNames(labels: Labels, treasuryId: string): Names {
  const known = (address: string) => labels.addresses[address] ?? (isDemo ? DEMO.addresses[address] : undefined);
  return {
    known,
    address: (address) => known(address) ?? shortAddress(address),
    department: (n) =>
      labels.departments[treasuryId]?.[n] ??
      (isDemo ? DEMO.departments[treasuryId]?.[n] : undefined) ??
      `Department ${n}`,
  };
}

/** Names as this browser knows them. Always show the address next to a name when money is involved. */
export function useNames(treasuryId: string): Names {
  const labels = useSyncExternalStore(subscribe, read, () => EMPTY);
  return useMemo(() => makeNames(labels, treasuryId), [labels, treasuryId]);
}

/** Addresses this browser has names for, to pick from instead of typing one. */
export function useKnownAddresses(): { value: string; label: string }[] {
  const labels = useSyncExternalStore(subscribe, read, () => EMPTY);
  return useMemo(
    () =>
      Object.entries({ ...(isDemo ? DEMO.addresses : {}), ...labels.addresses }).map(([value, label]) => ({
        value,
        label,
      })),
    [labels],
  );
}
