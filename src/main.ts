import "leaflet/dist/leaflet.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/layout.css";

import { registerSW } from "virtual:pwa-register";
import { computeNavigationVector, releaseScreenWakeLock, requestScreenWakeLock, triggerArrivalFeedback } from "./field/field-nav.ts";
import { OfflineBoxController } from "./field/offline-box-downloader.ts";
import { importGeoFile, recomputeProject } from "./geo/importers.ts";
import { formatAzimuthGms } from "./geo/utm-math.ts";
import { getActiveZone, onZoneChange, projectPoint, registerZonePromptHandler, setActiveZone } from "./geo/utm-zone-manager.ts";
import { EarthViewer, type LayerKey } from "./map/earth-viewer.ts";
import { migrateLegacyDataIfNeeded, requestStoragePersistence } from "./storage/db.ts";
import { ensureActiveProject, saveProject } from "./storage/project-store.ts";
import { appendTrackPoint, listProjectTrack } from "./storage/track-store.ts";
import type { BasemapProvider, CroquiPoint, LatLon, Project, TrackPoint } from "./types/domain.ts";
import type { AppContext } from "./ui/context.ts";
import { showActionDialog, showAlert, showConfirm, showToast, showZoneDialog } from "./ui/dialogs.ts";
import { runViewTransition } from "./ui/dom.ts";
import { renderCroquiPage } from "./ui/pages/page-croqui.ts";
import { renderExportPage } from "./ui/pages/page-export.ts";
import { renderGpsPage } from "./ui/pages/page-gps.ts";
import { renderKmlPage } from "./ui/pages/page-kml.ts";
import { renderOfflinePage } from "./ui/pages/page-offline.ts";
import { renderProjectsPage } from "./ui/pages/page-projects.ts";
import { renderVistoriaPage } from "./ui/pages/page-vistoria.ts";
import { initThemeSync, toggleColorScheme } from "./ui/theme.ts";

const PAGES: Record<string, (host: HTMLElement, ctx: AppContext) => void | Promise<void>> = {
  projects: renderProjectsPage, kml: renderKmlPage, croqui: renderCroquiPage,
  vistoria: renderVistoriaPage, gps: renderGpsPage, offline: renderOfflinePage, export: renderExportPage,
};

const viewer = new EarthViewer("map");
const boxCtrl = new OfflineBoxController(viewer.map);
const el = (id: string) => document.getElementById(id)!;

let activeProject: Project;
let activeTracks: TrackPoint[] = [];
let activeBasemap: BasemapProvider = "esri";
let trackingActive = false;
let headingDeg: number | null = null;
let pendingCoord: LatLon | null = null;
let editingCroqui: CroquiPoint | null = null;
let gpsUiListener: ((d?: { lat: number; lon: number; accuracy: number }) => void) | null = null;
let stakeoutTarget: { label: string; lat: number; lon: number } | null = null;

function updateNet() {
  const b = el("netBadge");
  b.textContent = navigator.onLine ? "ON" : "OFF";
  b.className = `pill mono ${navigator.onLine ? "pill-online" : "pill-offline"}`;
}

function updateZonePill(info: ReturnType<typeof getActiveZone>) {
  const b = el("zoneBadge");
  b.textContent = `${info.zone}${info.hemi}`;
  b.className = `pill mono ${info.extrapolated ? "pill-warn" : ""}`;
  if (activeProject) {
    activeProject.activeZone = info;
    if (activeProject.kmlFeatures?.length) {
      viewer.renderKml(recomputeProject(activeProject.kmlFeatures, activeProject.kmlName), false);
    }
  }
}

function updateStakeoutHud() {
  const hud = el("stakeoutHud");
  if (!stakeoutTarget) { hud.classList.add("hidden"); viewer.renderStakeoutGuide(null); return; }
  hud.classList.remove("hidden");
  viewer.renderStakeoutGuide({ lat: stakeoutTarget.lat, lon: stakeoutTarget.lon });
  if (!viewer.lastGps) {
    el("hudInfo").textContent = `Alvo: ${stakeoutTarget.label} • Aguardando GPS`;
    return;
  }
  const uGps = projectPoint(viewer.lastGps.lat, viewer.lastGps.lon);
  const uTgt = projectPoint(stakeoutTarget.lat, stakeoutTarget.lon);
  const v = computeNavigationVector(uGps, uTgt, headingDeg);
  if (!v) return;
  el("hudArrow").style.transform = `rotate(${v.relativeDeg - 90}deg)`;
  el("hudInfo").textContent = `${stakeoutTarget.label} • ${v.distM.toFixed(1)}m (${formatAzimuthGms(v.targetAzDeg)}) ΔN:${v.dN.toFixed(1)} ΔE:${v.dE.toFixed(1)}${v.precisionMode ? " • BULLSEYE" : ""}`;
  if (v.arrived) triggerArrivalFeedback();
}

async function renderProjectOnMap(proj: Project, fit = false) {
  el("topProjectName").textContent = proj.farm || "SR-CAMPO";
  if (proj.activeZone?.zone) setActiveZone(proj.activeZone.zone, proj.activeZone.hemi, proj.activeZone.extrapolated);
  activeTracks = await listProjectTrack(proj.id);
  viewer.renderKml(proj.kmlFeatures?.length ? recomputeProject(proj.kmlFeatures, proj.kmlName) : null, fit);
  viewer.renderCroqui(proj.croquiPoints || [], async (pt, idx) => {
    const act = await showActionDialog(pt.code, `${pt.pointType} • Divisa: ${pt.boundaryType}`, [
      { label: "Editar Ponto", value: "edit", className: "btn btn-primary" },
      { label: "Locar / Ir até", value: "stakeout", className: "btn btn-topo" },
      { label: "Mover no Mapa", value: "move", className: "btn" },
      { label: "Excluir", value: "delete", className: "btn btn-danger" },
    ]);
    if (act === "edit") { editingCroqui = pt; openPage("croqui"); }
    else if (act === "stakeout") startStakeout(pt.code, pt.lat, pt.lon);
    else if (act === "move") {
      requestMapPick("croqui", `Toque na nova posição de ${pt.code}`, async (c) => {
        pt.lat = c.lat; pt.lon = c.lon;
        await saveProject(activeProject);
        await renderProjectOnMap(activeProject);
        showToast(`${pt.code} movido.`);
      });
    } else if (act === "delete") {
      activeProject.croquiPoints.splice(idx, 1);
      await saveProject(activeProject);
      await renderProjectOnMap(activeProject);
    }
  });
  viewer.renderTrees(proj.trees || [], async (tr, idx) => {
    const act = await showActionDialog(`A${idx + 1} • ${tr.popular}`, `DAP ${tr.dapCm.toFixed(1)} cm • Vol ${tr.volM3.toFixed(4)} m³`, [
      { label: "Locar / Ir até", value: "stakeout", className: "btn btn-topo" },
      { label: "Excluir Árvore", value: "delete", className: "btn btn-danger" },
    ]);
    if (act === "stakeout") startStakeout(`A${idx + 1} ${tr.popular}`, tr.lat, tr.lon);
    else if (act === "delete") {
      activeProject.trees.splice(idx, 1);
      await saveProject(activeProject);
      await renderProjectOnMap(activeProject);
    }
  });
  viewer.renderTrack(activeTracks);
}

function setActiveDock(key: string) {
  document.querySelectorAll<HTMLElement>(".dock-btn").forEach((b) => b.classList.toggle("active", b.dataset.nav === key));
}

function closePage() {
  runViewTransition(() => {
    el("pageHost").classList.add("hidden");
    el("pageHost").replaceChildren();
    gpsUiListener = null;
    setActiveDock("map");
  });
}

function openPage(name: string) {
  (el("morePopover") as HTMLElement & { hidePopover?: () => void }).hidePopover?.();
  if (!PAGES[name]) return closePage();
  const host = el("pageHost");
  runViewTransition(() => {
    host.classList.remove("hidden");
    PAGES[name](host, appCtx);
    setActiveDock(["croqui", "vistoria", "gps"].includes(name) ? name : "more");
  }, () => host.querySelector<HTMLElement>("h3"));
}

function cancelCaptures() {
  viewer.cancelSingleTapCapture();
  boxCtrl.cancelTwoTapSelection();
  el("captureBanner").classList.add("hidden");
}

function requestMapPick(targetPage: string, text: string, onPicked?: (c: LatLon) => void) {
  closePage();
  cancelCaptures();
  el("captureText").textContent = text;
  el("captureBanner").classList.remove("hidden");
  viewer.startSingleTapCapture((coord) => {
    el("captureBanner").classList.add("hidden");
    if (onPicked) { onPicked(coord); return; }
    pendingCoord = coord;
    openPage(targetPage);
  });
}

function startOfflineTwoTap() {
  closePage();
  cancelCaptures();
  el("captureBanner").classList.remove("hidden");
  boxCtrl.startTwoTapSelection(
    (step) => {
      el("captureText").textContent = step === 1 ? "Offline: toque no canto inferior esquerdo (1/2)" : "Offline: toque no canto superior direito (2/2)";
    },
    () => { el("captureBanner").classList.add("hidden"); openPage("offline"); }
  );
}

function startStakeout(label: string, lat: number, lon: number) {
  stakeoutTarget = { label, lat, lon };
  if (viewer.watchId === null) toggleGps();
  requestScreenWakeLock();
  updateStakeoutHud();
  viewer.flyTo(lat, lon, 17);
}

function toggleGps() {
  const on = viewer.toggleGps(
    async ({ lat, lon, accuracy }) => {
      if (trackingActive && activeProject) {
        const last = activeTracks[activeTracks.length - 1];
        if (!last || Math.hypot(last.lat - lat, last.lon - lon) > 0.00003) {
          const pt: TrackPoint = { projectId: activeProject.id, lat, lon, accuracy, ts: Date.now() };
          activeTracks.push(pt);
          await appendTrackPoint(pt);
          viewer.renderTrack(activeTracks);
        }
      }
      updateStakeoutHud();
      gpsUiListener?.({ lat, lon, accuracy });
    },
    (msg) => showAlert("GPS", msg)
  );
  if (!on) { trackingActive = false; releaseScreenWakeLock(); }
}

const appCtx: AppContext = {
  viewer, boxCtrl,
  getProject: () => activeProject,
  getTracks: () => activeTracks,
  setTracks: (t) => { activeTracks = t; },
  getBasemap: () => activeBasemap,
  closePage, openPage, requestMapPick, startOfflineTwoTap,
  consumePendingCoord: () => { const c = pendingCoord; pendingCoord = null; return c; },
  getEditingCroqui: () => editingCroqui,
  setEditingCroqui: (pt) => { editingCroqui = pt; },
  onProjectChanged: async (proj, fit = false) => { activeProject = proj; await renderProjectOnMap(proj, fit); },
  isGpsOn: () => viewer.watchId !== null,
  toggleGps,
  isTracking: () => trackingActive,
  toggleTracking: () => {
    trackingActive = !trackingActive;
    if (trackingActive) {
      requestScreenWakeLock();
      if (viewer.watchId === null) toggleGps();
    } else if (!stakeoutTarget) {
      releaseScreenWakeLock();
    }
  },
  getHeading: () => headingDeg,
  setHeading: (deg) => { headingDeg = deg; updateStakeoutHud(); },
  setGpsListener: (fn) => { gpsUiListener = fn; },
  startStakeout,
};

function bindEvents() {
  el("btnTopProject").onclick = () => openPage("projects");
  el("btnThemeToggle").onclick = () => {
    const s = toggleColorScheme();
    showToast(s === "light" ? "Modo Sol Forte ativado" : "Dark Glass ativado", 1800);
  };
  el("fabPoint").onclick = () => { editingCroqui = null; requestMapPick("croqui", "Toque no mapa para marcar o Ponto"); };
  el("fabTree").onclick = () => requestMapPick("vistoria", "Toque no mapa para marcar a Árvore");
  el("fabOffline").onclick = () => startOfflineTwoTap();
  el("fabMeasure").onclick = () => {
    cancelCaptures();
    el("measureHud").classList.remove("hidden");
    el("measureText").textContent = "Toque no mapa para medir";
    viewer.startMeasure(({ count, totalDistM, lastAzDeg, areaHa }) => {
      const az = lastAzDeg !== null ? ` • Az ${formatAzimuthGms(lastAzDeg)}` : "";
      const area = count >= 3 ? ` • ${areaHa.toFixed(4)} ha` : "";
      el("measureText").textContent = `${count} pts • ${totalDistM.toFixed(2)} m${az}${area}`;
    });
  };
  el("btnStopMeasure").onclick = () => { viewer.stopMeasure(); el("measureHud").classList.add("hidden"); };
  el("btnStopStakeout").onclick = () => { stakeoutTarget = null; updateStakeoutHud(); if (!trackingActive) releaseScreenWakeLock(); };
  el("btnCancelCapture").onclick = cancelCaptures;

  document.querySelectorAll<HTMLElement>("[data-basemap]").forEach((b) => {
    b.onclick = () => {
      activeBasemap = b.dataset.basemap as BasemapProvider;
      viewer.setBasemap(activeBasemap);
      showToast(`Base: ${b.textContent}`);
    };
  });
  document.querySelectorAll<HTMLInputElement>("[data-layer]").forEach((cb) => {
    cb.onchange = () => viewer.setLayerVisible(cb.dataset.layer as LayerKey, cb.checked);
  });

  document.querySelectorAll<HTMLElement>(".dock-btn").forEach((btn) => {
    btn.onclick = () => {
      const nav = btn.dataset.nav!;
      if (nav === "map") closePage();
      else if (nav !== "more") openPage(nav);
    };
  });
  document.querySelectorAll<HTMLElement>("#morePopover [data-page]").forEach((btn) => {
    btn.onclick = () => openPage(btn.dataset.page!);
  });

  viewer.map.on("mousemove", (e) => {
    const u = projectPoint(e.latlng.lat, e.latlng.lng);
    el("cursorCoord").textContent = `E ${u.easting.toFixed(1)} N ${u.northing.toFixed(1)} • ${u.epsg}`;
  });
}

(async function init() {
  initThemeSync();
  registerZonePromptHandler(showZoneDialog);
  onZoneChange(updateZonePill);
  updateNet();
  window.addEventListener("online", updateNet);
  window.addEventListener("offline", updateNet);

  await migrateLegacyDataIfNeeded();
  requestStoragePersistence();
  activeProject = await ensureActiveProject();
  await renderProjectOnMap(activeProject, true);
  updateZonePill(getActiveZone());
  bindEvents();

  const updateSW = registerSW({
    onNeedRefresh: async () => {
      if (await showConfirm("Atualização Disponível", "Nova versão do SR-CAMPO pronta. Atualizar agora?", "Atualizar")) {
        updateSW(true);
      }
    },
  });

  const lq = (window as unknown as { launchQueue?: { setConsumer: (cb: (p: { files: any[] }) => void) => void } }).launchQueue;
  lq?.setConsumer(async (params) => {
    if (!params.files?.length) return;
    const file = await params.files[0].getFile();
    const res = await importGeoFile(file);
    activeProject.kmlName = res.fileName;
    activeProject.kmlFeatures = res.features;
    activeProject.kmlTotals = res.totals;
    activeProject.activeZone = res.zoneInfo;
    await saveProject(activeProject);
    await renderProjectOnMap(activeProject, true);
    showToast(`Arquivo ${file.name} importado.`);
  });
})();
