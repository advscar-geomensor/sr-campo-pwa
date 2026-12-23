export const DB_NAME = "sr-campo-v3";
export const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

export function openAppDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("projects")) {
        db.createObjectStore("projects", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("media")) {
        const media = db.createObjectStore("media", { keyPath: "id" });
        media.createIndex("projectId", "projectId", { unique: false });
      }
      if (!db.objectStoreNames.contains("tracks")) {
        const tracks = db.createObjectStore("tracks", { keyPath: "id", autoIncrement: true });
        tracks.createIndex("projectId", "projectId", { unique: false });
      }
      if (!db.objectStoreNames.contains("tiles")) {
        const tiles = db.createObjectStore("tiles", { keyPath: "key" });
        tiles.createIndex("areaId", "areaId", { unique: false });
      }
      if (!db.objectStoreNames.contains("areas")) {
        const areas = db.createObjectStore("areas", { keyPath: "id" });
        areas.createIndex("projectId", "projectId", { unique: false });
      }
      if (!db.objectStoreNames.contains("customSpecies")) {
        db.createObjectStore("customSpecies", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

export function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function requestStoragePersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch {
    // Ignore unsupported storage persist
  }
  return false;
}

export async function getStorageEstimate(): Promise<{ usageMb: number; quotaMb: number }> {
  try {
    const est = await navigator.storage?.estimate?.();
    if (est) {
      return {
        usageMb: (est.usage || 0) / (1024 * 1024),
        quotaMb: (est.quota || 0) / (1024 * 1024),
      };
    }
  } catch {
    // Ignore
  }
  return { usageMb: 0, quotaMb: 0 };
}

async function readLegacyStore(dbName: string, storeName: string): Promise<any[]> {
  try {
    const dbs = (await indexedDB.databases?.()) || [];
    if (dbs.length > 0 && !dbs.some((d) => d.name === dbName)) return [];
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open(dbName);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    if (!db.objectStoreNames.contains(storeName)) {
      db.close();
      return [];
    }
    const rows = await reqToPromise(db.transaction(storeName, "readonly").objectStore(storeName).getAll());
    db.close();
    return rows || [];
  } catch {
    return [];
  }
}

export async function migrateLegacyDataIfNeeded(): Promise<void> {
  const flag = "sr_campo_v3_migrated";
  if (localStorage.getItem(flag)) return;
  try {
    const db = await openAppDb();
    const existing = await reqToPromise(db.transaction("projects", "readonly").objectStore("projects").count());
    if (existing > 0) {
      localStorage.setItem(flag, "1");
      return;
    }
    const legacyProjs = await readLegacyStore("sr-campo-projects-v2", "projects");
    for (const lp of legacyProjs) {
      const photoIds: string[] = [];
      const croquiPoints = [];
      for (const pt of lp.croquiPoints || []) {
        const ptPhotoIds: string[] = [];
        for (const ph of pt.photos || []) {
          const id = `med-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          if (ph.blob instanceof Blob) {
            const tx = db.transaction("media", "readwrite");
            tx.objectStore("media").put({ id, projectId: lp.id, blob: ph.blob, thumbBlob: ph.blob, name: ph.name || "foto.jpg", label: ph.label || "CROQUI", createdAt: Date.now() });
            await txDone(tx);
            ptPhotoIds.push(id);
          }
        }
        croquiPoints.push({ ...pt, photoIds: ptPhotoIds, createdAt: Date.now() });
      }
      for (const ph of lp.photos || []) {
        if (ph.blob instanceof Blob) {
          const id = `med-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          const tx = db.transaction("media", "readwrite");
          tx.objectStore("media").put({ id, projectId: lp.id, blob: ph.blob, thumbBlob: ph.blob, name: ph.name || "foto.jpg", label: ph.label || "VISTORIA", createdAt: Date.now() });
          await txDone(tx);
          photoIds.push(id);
        }
      }
      const tx = db.transaction(["projects", "tracks"], "readwrite");
      tx.objectStore("projects").put({
        id: lp.id, owner: lp.owner || "", farm: lp.farm || "Sem Nome", matricula: lp.matricula || "",
        city: lp.city || "Uberaba/MG", activeZone: lp.activeZone || { zone: 23, hemi: "S", epsg: "EPSG:31983", extrapolated: false },
        kmlName: lp.kmlName || "", kmlFeatures: lp.kmlFeatures || [], kmlTotals: lp.kmlTotals || null,
        croquiPoints, trees: lp.trees || [], checklist: lp.checklist || [], photoIds,
        signatureDataUrl: lp.signatureDataUrl || "", createdAt: lp.createdAt || Date.now(), updatedAt: lp.updatedAt || Date.now(),
      });
      for (const trk of lp.trackPoints || []) {
        tx.objectStore("tracks").add({ projectId: lp.id, lat: trk.lat, lon: trk.lon, ts: trk.ts || Date.now() });
      }
      await txDone(tx);
    }
    const legacyAreas = await readLegacyStore("sr-campo-offline-v1", "areas");
    const legacyTiles = await readLegacyStore("sr-campo-offline-v1", "tiles");
    if (legacyAreas.length || legacyTiles.length) {
      const tx = db.transaction(["areas", "tiles"], "readwrite");
      legacyAreas.forEach((a) => tx.objectStore("areas").put(a));
      legacyTiles.forEach((t) => tx.objectStore("tiles").put(t));
      await txDone(tx);
    }
    localStorage.setItem(flag, "1");
  } catch {
    // Non-blocking migration
  }
}
