const DB_NAME = "sr-campo-offline-v1";
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("tiles")) {
        const tiles = db.createObjectStore("tiles", { keyPath: "key" });
        tiles.createIndex("areaId", "areaId", { unique: false });
      }
      if (!db.objectStoreNames.contains("areas")) {
        db.createObjectStore("areas", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txPromise(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export function tileKey(provider, z, x, y) {
  return `${provider}/${z}/${x}/${y}`;
}

export async function saveTile({ key, areaId, blob }) {
  const db = await openDb();
  const tx = db.transaction("tiles", "readwrite");
  tx.objectStore("tiles").put({ key, areaId, blob, savedAt: Date.now() });
  await txPromise(tx);
}

export async function getTile(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("tiles", "readonly");
    const req = tx.objectStore("tiles").get(key);
    req.onsuccess = () => resolve(req.result?.blob ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function saveArea(area) {
  const db = await openDb();
  const tx = db.transaction("areas", "readwrite");
  tx.objectStore("areas").put(area);
  await txPromise(tx);
}

export async function listAreas(projectId = null) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("areas", "readonly");
    const req = tx.objectStore("areas").getAll();
    req.onsuccess = () => {
      let rows = req.result || [];
      if (projectId) rows = rows.filter((a) => !a.projectId || a.projectId === projectId);
      resolve(rows.sort((a, b) => b.createdAt - a.createdAt));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteArea(areaId) {
  const db = await openDb();
  const tx = db.transaction(["areas", "tiles"], "readwrite");
  tx.objectStore("areas").delete(areaId);
  const index = tx.objectStore("tiles").index("areaId");
  const cursorReq = index.openCursor(IDBKeyRange.only(areaId));
  cursorReq.onsuccess = () => {
    const cursor = cursorReq.result;
    if (cursor) {
      cursor.delete();
      cursor.continue();
    }
  };
  await txPromise(tx);
}

export async function getStorageStats(projectId = null) {
  const areas = await listAreas(projectId);
  const totalTiles = areas.reduce((s, a) => s + (a.tileCount || 0), 0);
  const totalBytes = areas.reduce((s, a) => s + (a.bytes || 0), 0);
  return { areaCount: areas.length, totalTiles, totalBytes };
}

export async function clearAllOffline() {
  const db = await openDb();
  const tx = db.transaction(["areas", "tiles"], "readwrite");
  tx.objectStore("areas").clear();
  tx.objectStore("tiles").clear();
  await txPromise(tx);
}
