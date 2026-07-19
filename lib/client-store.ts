"use client";

import type { CurveSnapshot, PaperPortfolio } from "./types";

const DB_NAME = "polybot";
const DB_VERSION = 1;
const SNAPSHOT_STORE = "snapshots";
const PAPER_KEY = "polybot:paper";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(SNAPSHOT_STORE)) {
        request.result.createObjectStore(SNAPSHOT_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local snapshot store."));
  });
}

export async function saveLocalSnapshot(snapshot: CurveSnapshot): Promise<void> {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(SNAPSHOT_STORE, "readwrite");
    transaction.objectStore(SNAPSHOT_STORE).put(snapshot);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not save snapshot."));
  });
  database.close();
}

export async function getLocalSnapshots(): Promise<CurveSnapshot[]> {
  const database = await openDatabase();
  const snapshots = await new Promise<CurveSnapshot[]>((resolve, reject) => {
    const request = database.transaction(SNAPSHOT_STORE).objectStore(SNAPSHOT_STORE).getAll();
    request.onsuccess = () => resolve(request.result as CurveSnapshot[]);
    request.onerror = () => reject(request.error ?? new Error("Could not read snapshots."));
  });
  database.close();
  return snapshots.sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
}

export function loadPaperPortfolio(initialCapital = 100): PaperPortfolio {
  try {
    const raw = localStorage.getItem(PAPER_KEY);
    if (raw) return JSON.parse(raw) as PaperPortfolio;
  } catch {
    // Corrupt or blocked local storage falls back to a clean paper portfolio.
  }
  return { initialCapital, cash: initialCapital, realizedPnl: 0, positions: {}, trades: [] };
}

export function savePaperPortfolio(portfolio: PaperPortfolio): void {
  localStorage.setItem(PAPER_KEY, JSON.stringify(portfolio));
}
