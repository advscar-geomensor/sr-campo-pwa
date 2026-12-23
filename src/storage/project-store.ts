import { createDefaultChecklist } from "../geo/environmental-tools.ts";
import type { Project, SpeciesItem } from "../types/domain.ts";
import { openAppDb, reqToPromise, txDone } from "./db.ts";

const ACTIVE_KEY = "sr_campo_active_project_id";

export function createBlankProject(fields: Partial<Project> = {}): Project {
  const now = Date.now();
  return {
    id: fields.id || `proj-${now}`,
    owner: fields.owner || "",
    farm: fields.farm || "Novo Levantamento",
    matricula: fields.matricula || "",
    city: fields.city || "Uberaba/MG",
    activeZone: fields.activeZone || { zone: 23, hemi: "S", epsg: "EPSG:31983", extrapolated: false },
    kmlName: fields.kmlName || "",
    kmlFeatures: fields.kmlFeatures || [],
    kmlTotals: fields.kmlTotals || null,
    croquiPoints: fields.croquiPoints || [],
    trees: fields.trees || [],
    checklist: fields.checklist || createDefaultChecklist(),
    photoIds: fields.photoIds || [],
    signatureDataUrl: fields.signatureDataUrl || "",
    createdAt: fields.createdAt || now,
    updatedAt: now,
  };
}

export function getActiveProjectId(): string {
  return localStorage.getItem(ACTIVE_KEY) || "";
}

export function setActiveProjectId(id: string): void {
  localStorage.setItem(ACTIVE_KEY, id);
}

export async function listProjects(): Promise<Project[]> {
  const db = await openAppDb();
  const rows = await reqToPromise<Project[]>(db.transaction("projects", "readonly").objectStore("projects").getAll());
  return (rows || []).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getProject(id: string): Promise<Project | null> {
  const db = await openAppDb();
  const row = await reqToPromise<Project | undefined>(db.transaction("projects", "readonly").objectStore("projects").get(id));
  return row || null;
}

export async function saveProject(project: Project): Promise<Project> {
  const copy: Project = { ...project, updatedAt: Date.now() };
  const db = await openAppDb();
  const tx = db.transaction("projects", "readwrite");
  tx.objectStore("projects").put(copy);
  await txDone(tx);
  return copy;
}

export async function createProject(fields: Partial<Project>): Promise<Project> {
  const proj = createBlankProject(fields);
  await saveProject(proj);
  setActiveProjectId(proj.id);
  return proj;
}

export async function deleteProject(id: string): Promise<void> {
  const db = await openAppDb();
  const tx = db.transaction(["projects", "media", "tracks"], "readwrite");
  tx.objectStore("projects").delete(id);
  for (const storeName of ["media", "tracks"] as const) {
    const idx = tx.objectStore(storeName).index("projectId");
    const req = idx.openCursor(IDBKeyRange.only(id));
    req.onsuccess = () => {
      const c = req.result;
      if (c) {
        c.delete();
        c.continue();
      }
    };
  }
  await txDone(tx);
}

export async function ensureActiveProject(): Promise<Project> {
  const all = await listProjects();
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

export function exportProjectJson(project: Project): string {
  return JSON.stringify(project, null, 2);
}

export async function importProjectJson(rawText: string): Promise<Project> {
  const parsed = JSON.parse(rawText);
  if (!parsed || typeof parsed !== "object") throw new Error("JSON de projeto inválido.");
  const src = parsed.project ? parsed.project : parsed;
  const proj = createBlankProject({ ...src, id: `proj-${Date.now()}` });
  await saveProject(proj);
  setActiveProjectId(proj.id);
  return proj;
}

export async function listCustomSpecies(): Promise<SpeciesItem[]> {
  const db = await openAppDb();
  return reqToPromise<SpeciesItem[]>(db.transaction("customSpecies", "readonly").objectStore("customSpecies").getAll());
}

export async function saveCustomSpecies(item: SpeciesItem): Promise<void> {
  const db = await openAppDb();
  const tx = db.transaction("customSpecies", "readwrite");
  tx.objectStore("customSpecies").put({ ...item, id: item.id || `sp-${Date.now()}`, custom: true });
  await txDone(tx);
}
