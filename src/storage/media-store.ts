import type { MediaAsset } from "../types/domain.ts";
import { openAppDb, reqToPromise, txDone } from "./db.ts";

export async function saveMediaAsset(asset: MediaAsset): Promise<MediaAsset> {
  const db = await openAppDb();
  const tx = db.transaction("media", "readwrite");
  tx.objectStore("media").put(asset);
  await txDone(tx);
  return asset;
}

export async function getMediaAsset(id: string): Promise<MediaAsset | null> {
  const db = await openAppDb();
  const row = await reqToPromise<MediaAsset | undefined>(
    db.transaction("media", "readonly").objectStore("media").get(id)
  );
  return row || null;
}

export async function listProjectMedia(projectId: string): Promise<MediaAsset[]> {
  const db = await openAppDb();
  const rows = await reqToPromise<MediaAsset[]>(
    db.transaction("media", "readonly").objectStore("media").index("projectId").getAll(IDBKeyRange.only(projectId))
  );
  return (rows || []).sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteMediaAsset(id: string): Promise<void> {
  const db = await openAppDb();
  const tx = db.transaction("media", "readwrite");
  tx.objectStore("media").delete(id);
  await txDone(tx);
}
