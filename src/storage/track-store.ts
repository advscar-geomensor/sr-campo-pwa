import type { TrackPoint } from "../types/domain.ts";
import { openAppDb, reqToPromise, txDone } from "./db.ts";

export async function appendTrackPoint(point: TrackPoint): Promise<void> {
  const db = await openAppDb();
  const tx = db.transaction("tracks", "readwrite");
  tx.objectStore("tracks").add(point);
  await txDone(tx);
}

export async function listProjectTrack(projectId: string): Promise<TrackPoint[]> {
  const db = await openAppDb();
  const rows = await reqToPromise<TrackPoint[]>(
    db.transaction("tracks", "readonly").objectStore("tracks").index("projectId").getAll(IDBKeyRange.only(projectId))
  );
  return (rows || []).sort((a, b) => a.ts - b.ts);
}

export async function clearProjectTrack(projectId: string): Promise<void> {
  const db = await openAppDb();
  const tx = db.transaction("tracks", "readwrite");
  const idx = tx.objectStore("tracks").index("projectId");
  const req = idx.openCursor(IDBKeyRange.only(projectId));
  req.onsuccess = () => {
    const c = req.result;
    if (c) {
      c.delete();
      c.continue();
    }
  };
  await txDone(tx);
}
