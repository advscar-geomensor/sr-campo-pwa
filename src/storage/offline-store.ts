import type { BasemapProvider, OfflineArea } from "../types/domain.ts";
import { openAppDb, reqToPromise, txDone } from "./db.ts";

export function tileKey(provider: BasemapProvider, z: number, x: number, y: number): string {
  return `${provider}/${z}/${x}/${y}`;
}

export async function hasTile(key: string): Promise<boolean> {
  const db = await openAppDb();
  const count = await reqToPromise(db.transaction("tiles", "readonly").objectStore("tiles").count(key));
  return count > 0;
}

export async function saveTile(entry: { key: string; areaId: string; blob: Blob }): Promise<void> {
  const db = await openAppDb();
  const tx = db.transaction("tiles", "readwrite");
  tx.objectStore("tiles").put({ ...entry, savedAt: Date.now() });
  await txDone(tx);
}

export async function getTile(key: string): Promise<Blob | null> {
  const db = await openAppDb();
  const row = await reqToPromise<{ blob?: Blob } | undefined>(
    db.transaction("tiles", "readonly").objectStore("tiles").get(key)
  );
  return row?.blob ?? null;
}

export async function saveArea(area: OfflineArea): Promise<void> {
  const db = await openAppDb();
  const tx = db.transaction("areas", "readwrite");
  tx.objectStore("areas").put(area);
  await txDone(tx);
}

export async function listAreas(projectId: string | null = null): Promise<OfflineArea[]> {
  const db = await openAppDb();
  const rows = await reqToPromise<OfflineArea[]>(db.transaction("areas", "readonly").objectStore("areas").getAll());
  const filtered = projectId ? (rows || []).filter((a) => !a.projectId || a.projectId === projectId) : rows || [];
  return filtered.sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteArea(areaId: string): Promise<void> {
  const db = await openAppDb();
  const tx = db.transaction(["areas", "tiles"], "readwrite");
  tx.objectStore("areas").delete(areaId);
  const idx = tx.objectStore("tiles").index("areaId");
  const req = idx.openCursor(IDBKeyRange.only(areaId));
  req.onsuccess = () => {
    const c = req.result;
    if (c) {
      c.delete();
      c.continue();
    }
  };
  await txDone(tx);
}

export async function getStorageStats(projectId: string | null = null) {
  const areas = await listAreas(projectId);
  return {
    areaCount: areas.length,
    totalTiles: areas.reduce((s, a) => s + (a.tileCount || 0), 0),
    totalBytes: areas.reduce((s, a) => s + (a.bytes || 0), 0),
  };
}

export async function clearAllOffline(): Promise<void> {
  const db = await openAppDb();
  const tx = db.transaction(["areas", "tiles"], "readwrite");
  tx.objectStore("areas").clear();
  tx.objectStore("tiles").clear();
  await txDone(tx);
}
