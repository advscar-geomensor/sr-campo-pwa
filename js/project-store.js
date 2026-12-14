import { createDefaultChecklist } from "./environmental-tools.js";

const DB_NAME = "sr-campo-projects-v2";
const DB_VER = 1;
const ACTIVE_KEY = "sr_campo_active_project_id";

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("projects")) {
        db.createObjectStore("projects", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export function createBlankProject(fields = {}) {
  const now = Date.now();
  return {
    id: fields.id || `proj-${now}`,
    owner: fields.owner || "",
    farm: fields.farm || "Novo Levantamento",
    matricula: fields.matricula || "",
    city: fields.city || "Uberaba/MG",
    activeZone: fields.activeZone || { zone: 23, hemi: "S", epsg: "EPSG:31983", extrapolated: false },
    kmlName: "",
    kmlFeatures: [],
    kmlTotals: null,
    croquiPoints: [],
    trees: [],
    trackPoints: [],
    checklist: createDefaultChecklist(),
    photos: [],
    signatureDataUrl: "",
    createdAt: now,
    updatedAt: now,
  };
}

export function getActiveProjectId() {
  return localStorage.getItem(ACTIVE_KEY) || "";
}

export function setActiveProjectId(id) {
  localStorage.setItem(ACTIVE_KEY, id);
}

export async function listProjects() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("projects", "readonly");
    const req = tx.objectStore("projects").getAll();
    req.onsuccess = () => resolve((req.result || []).sort((a, b) => b.updatedAt - a.updatedAt));
    req.onerror = () => reject(req.error);
  });
}

export async function getProject(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("projects", "readonly");
    const req = tx.objectStore("projects").get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function saveProject(project) {
  const copy = { ...project, updatedAt: Date.now() };
  const db = await openDb();
  const tx = db.transaction("projects", "readwrite");
  tx.objectStore("projects").put(copy);
  await txDone(tx);
  return copy;
}

export async function createProject(fields) {
  const proj = createBlankProject(fields);
  await saveProject(proj);
  setActiveProjectId(proj.id);
  return proj;
}

export async function deleteProject(id) {
  const db = await openDb();
  const tx = db.transaction("projects", "readwrite");
  tx.objectStore("projects").delete(id);
  await txDone(tx);
}

export async function ensureActiveProject() {
  let all = await listProjects();
  if (all.length === 0) {
    const seed = createBlankProject({ farm: "Fazenda Modelo — Uberaba", city: "Uberaba/MG" });
    await saveProject(seed);
    setActiveProjectId(seed.id);
    return seed;
  }
  const activeId = getActiveProjectId();
  const found = all.find((p) => p.id === activeId) || all[0];
  setActiveProjectId(found.id);
  return found;
}

export function exportProjectJson(project) {
  return JSON.stringify(project, null, 2);
}

export async function importProjectJson(rawText) {
  const parsed = JSON.parse(rawText);
  if (!parsed || typeof parsed !== "object") throw new Error("JSON de projeto inválido.");
  const proj = createBlankProject({ ...parsed, id: `proj-${Date.now()}` });
  Object.assign(proj, parsed, { id: `proj-${Date.now()}`, updatedAt: Date.now() });
  await saveProject(proj);
  setActiveProjectId(proj.id);
  return proj;
}
