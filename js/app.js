import { EarthViewer } from "./earth-viewer.js";
import { exportProjectKml, exportVerticesCsv, importGeoFile, recomputeProject } from "./kml-importer.js";
import { OfflineBoxController } from "./offline-box-downloader.js";
import { clearAllOffline, deleteArea, getStorageStats, listAreas } from "./offline-store.js";
import { initFieldToolsUi } from "./ui-field-tools.js";
import { getActiveZone, onZoneChange, projectPoint, setActiveZone } from "./utm-zone-manager.js";

const viewer = new EarthViewer("map");
const boxCtrl = new OfflineBoxController(viewer.map);

let currentProject = null;
let currentBasemap = "esri";
let waypointSeq = 1;
let markMode = false;
const fieldTools = initFieldToolsUi({ viewer, getProject: () => currentProject });

const el = (id) => document.getElementById(id);

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

function updateNetworkBadge() {
  const badge = el("netBadge");
  const online = navigator.onLine;
  badge.textContent = online ? "ONLINE" : "OFFLINE";
  badge.className = `pill mono ${online ? "pill-online" : "pill-offline"}`;
}

function updateZoneHud(info) {
  el("zoneBadge").textContent = `UTM ${info.zone}${info.hemi} (${info.epsg})`;
  el("zoneBadge").className = `pill mono ${info.extrapolated ? "pill-warn" : ""}`;
  el("zoneSelect").value = String(info.zone);
  el("extrapolationNotice").classList.toggle("hidden", !info.extrapolated);
  if (currentProject) {
    currentProject = recomputeProject(currentProject.features, currentProject.fileName);
    renderProjectPanel(currentProject);
    viewer.renderProject(currentProject);
  }
}

function renderProjectPanel(project) {
  const t = project.totals;
  el("mHa").textContent = `${t.hectares.toFixed(4)} ha`;
  el("mAlqMg").textContent = `${t.alqueireMineiro.toFixed(4)} alq`;
  el("mAlqSp").textContent = `${t.alqueirePaulista.toFixed(4)} alq`;
  el("mPerim").textContent = `${t.perimeterM.toFixed(2)} m`;
  el("btnExportCsv").disabled = false;
  el("btnExportKml").disabled = false;

  const list = el("vertexList");
  list.innerHTML = "";
  project.vertices.forEach((v) => {
    const row = document.createElement("div");
    row.className = "vertex-row mono";
    row.innerHTML = `<strong>${v.label}</strong><span>E ${v.utm.easting.toFixed(2)} | N ${v.utm.northing.toFixed(2)}</span>`;
    row.onclick = () => viewer.flyTo(v.lat, v.lon, 18);
    list.appendChild(row);
  });
}

async function refreshOfflineAreas() {
  const areas = await listAreas();
  const stats = await getStorageStats();
  const mb = (stats.totalBytes / (1024 * 1024)).toFixed(2);
  el("offlineStats").textContent = `${stats.areaCount} área(s) • ${stats.totalTiles} tiles • ${mb} MB`;

  const list = el("offlineAreasList");
  list.innerHTML = "";
  areas.forEach((a) => {
    const row = document.createElement("div");
    row.className = "vertex-row";
    row.innerHTML = `<div><strong>${a.name}</strong><div class="mono" style="opacity:.75">${a.provider.toUpperCase()} • z${a.zooms.join(",")} • ${a.tileCount} tiles</div></div>`;
    const del = document.createElement("button");
    del.className = "btn";
    del.textContent = "Excluir";
    del.onclick = async (ev) => {
      ev.stopPropagation();
      await deleteArea(a.id);
      refreshOfflineAreas();
    };
    row.onclick = () => {
      viewer.map.fitBounds([
        [a.bounds.south, a.bounds.west],
        [a.bounds.north, a.bounds.east],
      ]);
    };
    row.appendChild(del);
    list.appendChild(row);
  });
}

function downloadText(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function handleFile(file) {
  if (!file) return;
  try {
    currentProject = await importGeoFile(file);
    renderProjectPanel(currentProject);
    viewer.renderProject(currentProject);
    fieldTools.syncTargets(currentProject);
  } catch (err) {
    alert(err.message);
  }
}

function setupEvents() {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll(".tab-btn, .tab-panel").forEach((n) => n.classList.remove("active"));
      btn.classList.add("active");
      el(btn.dataset.tab).classList.add("active");
    };
  });

  el("btnToggleDrawer").onclick = () => el("sideDrawer").classList.toggle("collapsed");
  el("basemapSelect").onchange = (e) => {
    currentBasemap = e.target.value;
    viewer.setBasemap(currentBasemap);
  };
  el("zoneSelect").onchange = (e) => setActiveZone(Number(e.target.value), "S", false);

  el("fileInput").onchange = (e) => handleFile(e.target.files[0]);
  el("dropZone").onclick = () => el("fileInput").click();
  el("dropZone").ondragover = (e) => e.preventDefault();
  el("dropZone").ondrop = (e) => {
    e.preventDefault();
    handleFile(e.dataTransfer.files[0]);
  };

  el("btnExportCsv").onclick = () =>
    currentProject && downloadText(`${currentProject.fileName}.csv`, exportVerticesCsv(currentProject), "text/csv");
  el("btnExportKml").onclick = () =>
    currentProject && downloadText(`${currentProject.fileName}_utm.kml`, exportProjectKml(currentProject), "application/vnd.google-earth.kml+xml");

  el("btnDrawBox").onclick = () => boxCtrl.startDraw();
  el("btnQuickBox").onclick = () => boxCtrl.setQuickSquare(1000);
  boxCtrl.onSelectionChange = ({ zooms, count, max }) => {
    el("boxEstimate").textContent = `Zooms ${zooms.join("/")} (~1 m/px) • ${count}/${max} tiles`;
    el("btnDownloadBox").disabled = count === 0 || count > max;
  };

  el("btnDownloadBox").onclick = async () => {
    el("btnDownloadBox").disabled = true;
    el("btnCancelBox").disabled = false;
    try {
      await boxCtrl.downloadSelected({
        provider: currentBasemap,
        name: el("boxName").value.trim(),
        onProgress: ({ done, total }) => {
          const pct = Math.round((done / total) * 100);
          el("boxProgressFill").style.width = `${pct}%`;
          el("boxEstimate").textContent = `Baixando ${done}/${total} tiles (${pct}%)`;
        },
      });
      await refreshOfflineAreas();
    } catch (err) {
      if (err.name !== "AbortError") alert(err.message);
    } finally {
      el("btnDownloadBox").disabled = false;
      el("btnCancelBox").disabled = true;
    }
  };
  el("btnCancelBox").onclick = () => boxCtrl.cancelDownload();
  el("btnClearOffline").onclick = async () => {
    await clearAllOffline();
    refreshOfflineAreas();
  };

  el("btnGps").onclick = () => {
    const active = viewer.toggleGps(
      ({ lat, lon, accuracy, utm }) => {
        el("gpsStatus").textContent = `GPS ±${accuracy.toFixed(1)}m | E ${utm.easting.toFixed(2)} N ${utm.northing.toFixed(2)} (${lat.toFixed(5)}, ${lon.toFixed(5)})`;
        fieldTools.onGpsUpdate({ lat, lon, accuracy, utm });
      },
      (msg) => alert(`GPS: ${msg}`)
    );
    el("btnGps").textContent = active ? "Parar GPS" : "Ativar GPS";
  };

  el("btnMarkGps").onclick = () => {
    if (!viewer.lastGps) return alert("Ative o GPS primeiro.");
    const wp = viewer.addWaypoint(viewer.lastGps.lat, viewer.lastGps.lon, `PT-${waypointSeq++}`);
    el("waypointList").insertAdjacentHTML("afterbegin", `<div class="vertex-row mono"><strong>${wp.label}</strong><span>E ${wp.utm.easting.toFixed(2)} N ${wp.utm.northing.toFixed(2)}</span></div>`);
  };

  el("btnMarkMap").onclick = () => {
    markMode = !markMode;
    el("btnMarkMap").classList.toggle("btn-primary", markMode);
    viewer.map.getContainer().style.cursor = markMode ? "crosshair" : "";
  };

  viewer.map.on("click", (e) => {
    if (!markMode) return;
    const wp = viewer.addWaypoint(e.latlng.lat, e.latlng.lng, `PT-${waypointSeq++}`);
    el("waypointList").insertAdjacentHTML("afterbegin", `<div class="vertex-row mono"><strong>${wp.label}</strong><span>E ${wp.utm.easting.toFixed(2)} N ${wp.utm.northing.toFixed(2)}</span></div>`);
  });

  viewer.map.on("mousemove", (e) => {
    const utm = projectPoint(e.latlng.lat, e.latlng.lng);
    el("cursorCoord").textContent = `E ${utm.easting.toFixed(2)} m | N ${utm.northing.toFixed(2)} m | ${e.latlng.lat.toFixed(6)}, ${e.latlng.lng.toFixed(6)}`;
  });
}

registerServiceWorker();
onZoneChange(updateZoneHud);
updateZoneHud(getActiveZone());
updateNetworkBadge();
window.addEventListener("online", updateNetworkBadge);
window.addEventListener("offline", updateNetworkBadge);
setupEvents();
refreshOfflineAreas();
