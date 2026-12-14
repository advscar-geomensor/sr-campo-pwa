import { EarthViewer } from "./earth-viewer.js";
import { recomputeProject } from "./kml-importer.js";
import { OfflineBoxController } from "./offline-box-downloader.js";
import { renderCroquiPage } from "./page-croqui.js";
import { renderExportPage } from "./page-export.js";
import { renderGpsPage } from "./page-gps.js";
import { renderKmlPage } from "./page-kml.js";
import { renderOfflinePage } from "./page-offline.js";
import { renderProjectsPage } from "./page-projects.js";
import { renderVistoriaPage } from "./page-vistoria.js";
import { ensureActiveProject, saveProject } from "./project-store.js";
import { getActiveZone, onZoneChange, projectPoint, setActiveZone } from "./utm-zone-manager.js";

const BASEMAPS = [
  { id: "esri", label: "Esri" },
  { id: "opentopo", label: "Topo" },
  { id: "osm", label: "OSM" },
];

const PAGES = {
  projects: renderProjectsPage,
  kml: renderKmlPage,
  croqui: renderCroquiPage,
  vistoria: renderVistoriaPage,
  gps: renderGpsPage,
  offline: renderOfflinePage,
  export: renderExportPage,
};

const viewer = new EarthViewer("map");
const boxCtrl = new OfflineBoxController(viewer.map);
const el = (id) => document.getElementById(id);

let activeProject = null;
let basemapIdx = 0;
let trackingActive = false;
let headingDeg = null;
let pendingCoord = null;
let gpsUiListener = null;

if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});

function updateNet() {
  const b = el("netBadge");
  b.textContent = navigator.onLine ? "ON" : "OFF";
  b.className = `pill mono ${navigator.onLine ? "pill-online" : "pill-offline"}`;
}

function updateZonePill(info) {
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

function renderProjectOnMap(proj, fit = false) {
  el("topProjectName").textContent = proj.farm || "SR-CAMPO";
  if (proj.activeZone?.zone) setActiveZone(proj.activeZone.zone, proj.activeZone.hemi, proj.activeZone.extrapolated);
  viewer.renderKml(proj.kmlFeatures?.length ? recomputeProject(proj.kmlFeatures, proj.kmlName) : null, fit);
  viewer.renderCroqui(proj.croquiPoints || []);
  viewer.renderTrees(proj.trees || []);
  viewer.renderTrack(proj.trackPoints || []);
}

function setActiveDock(key) {
  document.querySelectorAll(".dock-btn").forEach((b) => b.classList.toggle("active", b.dataset.nav === key));
}

function closePage() {
  el("pageHost").classList.add("hidden");
  el("pageHost").innerHTML = "";
  el("moreSheet").classList.add("hidden");
  gpsUiListener = null;
  setActiveDock("map");
}

function openPage(name) {
  el("moreSheet").classList.add("hidden");
  if (!PAGES[name]) return closePage();
  const host = el("pageHost");
  host.classList.remove("hidden");
  PAGES[name](host, appCtx);
  setActiveDock(["croqui", "vistoria", "gps"].includes(name) ? name : "more");
}

function cancelCaptures() {
  viewer.cancelSingleTapCapture();
  boxCtrl.cancelTwoTapSelection();
  el("captureBanner").classList.add("hidden");
}

function requestMapPick(targetPage, text) {
  closePage();
  cancelCaptures();
  el("captureText").textContent = text;
  el("captureBanner").classList.remove("hidden");
  viewer.startSingleTapCapture((coord) => {
    el("captureBanner").classList.add("hidden");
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
    () => {
      el("captureBanner").classList.add("hidden");
      openPage("offline");
    }
  );
}

function toggleGps() {
  const on = viewer.toggleGps(
    async ({ lat, lon, accuracy, utm }) => {
      if (trackingActive && activeProject) {
        const last = activeProject.trackPoints[activeProject.trackPoints.length - 1];
        if (!last || Math.hypot(last.lat - lat, last.lon - lon) > 0.00003) {
          activeProject.trackPoints.push({ lat, lon, ts: Date.now() });
          await saveProject(activeProject);
          viewer.renderTrack(activeProject.trackPoints);
        }
      }
      gpsUiListener?.({ lat, lon, accuracy, utm });
    },
    (msg) => alert(`GPS: ${msg}`)
  );
  if (!on) trackingActive = false;
}

const appCtx = {
  viewer,
  boxCtrl,
  getProject: () => activeProject,
  getBasemap: () => BASEMAPS[basemapIdx].id,
  closePage,
  openPage,
  requestMapPick,
  startOfflineTwoTap,
  consumePendingCoord: () => { const c = pendingCoord; pendingCoord = null; return c; },
  onProjectChanged: (proj, fit = false) => { activeProject = proj; renderProjectOnMap(proj, fit); },
  isGpsOn: () => viewer.watchId !== null,
  toggleGps,
  isTracking: () => trackingActive,
  toggleTracking: () => {
    trackingActive = !trackingActive;
    if (trackingActive && viewer.watchId === null) toggleGps();
  },
  getHeading: () => headingDeg,
  setHeading: (deg) => { headingDeg = deg; },
  setGpsListener: (fn) => { gpsUiListener = fn; },
};

function bindEvents() {
  el("btnTopProject").onclick = () => openPage("projects");
  el("fabPoint").onclick = () => requestMapPick("croqui", "Toque no mapa para marcar o Ponto");
  el("fabTree").onclick = () => requestMapPick("vistoria", "Toque no mapa para marcar a Árvore");
  el("fabKml").onclick = () => openPage("kml");
  el("fabOffline").onclick = () => startOfflineTwoTap();
  el("fabLayer").onclick = () => {
    basemapIdx = (basemapIdx + 1) % BASEMAPS.length;
    viewer.setBasemap(BASEMAPS[basemapIdx].id);
    el("fabLayerName").textContent = BASEMAPS[basemapIdx].label;
  };
  el("btnCancelCapture").onclick = cancelCaptures;

  document.querySelectorAll(".dock-btn").forEach((btn) => {
    btn.onclick = () => {
      const nav = btn.dataset.nav;
      if (nav === "map") closePage();
      else if (nav === "more") el("moreSheet").classList.toggle("hidden");
      else openPage(nav);
    };
  });
  document.querySelectorAll("#moreSheet [data-page]").forEach((btn) => {
    btn.onclick = () => openPage(btn.dataset.page);
  });

  viewer.map.on("mousemove", (e) => {
    const u = projectPoint(e.latlng.lat, e.latlng.lng);
    el("cursorCoord").textContent = `E ${u.easting.toFixed(1)} N ${u.northing.toFixed(1)} • ${u.epsg}`;
  });
}

(async function init() {
  onZoneChange(updateZonePill);
  updateNet();
  window.addEventListener("online", updateNet);
  window.addEventListener("offline", updateNet);
  activeProject = await ensureActiveProject();
  renderProjectOnMap(activeProject, true);
  updateZonePill(getActiveZone());
  bindEvents();
})();
