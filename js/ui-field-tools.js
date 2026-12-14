import { processFieldPhoto } from "./camera-stamp.js";
import {
  SPECIES_CATALOG,
  calcBasalAreaM2,
  calcTreeVolumeM3,
  capToDap,
  createDefaultChecklist,
} from "./environmental-tools.js";
import {
  computeNavigationVector,
  enableCompass,
  initSignaturePad,
  triggerArrivalFeedback,
} from "./field-nav.js";
import { openOfficialA4Report } from "./report-generator.js";
import { formatAzimuthGms, parseAngleToDeg, utmToLatLon } from "./utm-math.js";
import { getActiveZone, projectPoint } from "./utm-zone-manager.js";

const el = (id) => document.getElementById(id);

export function initFieldToolsUi({ viewer, getProject }) {
  const trees = [];
  const photos = [];
  const checklist = createDefaultChecklist();
  let headingDeg = null;
  let lastGps = null;
  let sigPad = null;

  const populateSpecies = () => {
    const sel = el("treeSpecies");
    sel.innerHTML = SPECIES_CATALOG.map(
      (s, i) => `<option value="${i}">${s.popular} (${s.scientific})${s.protectedMg ? " ★" : ""}</option>`
    ).join("");
    const updateAlert = () => {
      const sp = SPECIES_CATALOG[Number(sel.value)];
      el("treeAlert").classList.toggle("hidden", !sp?.protectedMg);
      el("treeAlert").textContent = sp?.protectedMg ? `⚠ ${sp.note}` : "";
    };
    sel.onchange = updateAlert;
    updateAlert();
  };

  const renderChecklist = () => {
    const box = el("checklistBox");
    box.innerHTML = "";
    checklist.forEach((item) => {
      const row = document.createElement("div");
      row.className = "vertex-row";
      row.innerHTML = `<span style="flex:1">${item.title}</span>`;
      const sel = document.createElement("select");
      sel.className = "select-glass";
      ["CONFORME", "MODERADO", "CRÍTICO"].forEach((opt) => {
        const o = new Option(opt, opt, false, item.status === opt);
        sel.add(o);
      });
      sel.onchange = () => { item.status = sel.value; };
      row.appendChild(sel);
      box.appendChild(row);
    });
  };

  const updateNavigation = () => {
    const targetRaw = el("navTargetSelect").value;
    if (!targetRaw || !lastGps) return;
    const [e, n] = targetRaw.split(",").map(Number);
    const vec = computeNavigationVector(lastGps.utm, { easting: e, northing: n }, headingDeg);
    if (!vec) return;
    const bullseye = vec.precisionMode ? " • BULLSEYE <15m" : "";
    el("navReadout").textContent = `Dist: ${vec.distM.toFixed(2)} m | Az: ${formatAzimuthGms(vec.targetAzDeg)} | dE: ${vec.dE.toFixed(1)} dN: ${vec.dN.toFixed(1)}${bullseye}`;
    if (vec.arrived) triggerArrivalFeedback();
  };

  el("btnConvertGeo").onclick = () => {
    const lat = parseAngleToDeg(el("convLat").value);
    const lon = parseAngleToDeg(el("convLon").value);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      const u = projectPoint(lat, lon);
      el("convE").value = u.easting.toFixed(3);
      el("convN").value = u.northing.toFixed(3);
      viewer.flyTo(lat, lon, 17);
      return;
    }
    const e = Number(el("convE").value);
    const n = Number(el("convN").value);
    if (Number.isFinite(e) && Number.isFinite(n)) {
      const z = getActiveZone();
      const ll = utmToLatLon(e, n, z.zone, z.hemi);
      el("convLat").value = ll.lat.toFixed(6);
      el("convLon").value = ll.lon.toFixed(6);
      viewer.flyTo(ll.lat, ll.lon, 17);
    }
  };

  el("btnCompass").onclick = async () => {
    const ok = await enableCompass(
      (deg) => { headingDeg = deg; el("compassReadout").textContent = `Bússola: ${Math.round(deg)}°`; updateNavigation(); },
      (msg) => alert(msg)
    );
    if (ok) el("btnCompass").textContent = "Bússola Ativa";
  };

  el("navTargetSelect").onchange = updateNavigation;

  el("photoInput").onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await processFieldPhoto(file, {
      label: el("photoLabel").value.trim() || "VISTORIA",
      lat: lastGps?.lat,
      lon: lastGps?.lon,
      accuracy: lastGps?.accuracy,
      heading: headingDeg,
    });
    photos.push(res);
    const img = document.createElement("img");
    img.src = res.dataUrl;
    img.title = "Clique para baixar foto carimbada";
    img.className = "photo-thumb";
    img.onclick = () => {
      const a = document.createElement("a");
      a.href = res.dataUrl;
      a.download = res.name;
      a.click();
    };
    el("photoGallery").prepend(img);
    e.target.value = "";
  };

  el("btnAddTree").onclick = () => {
    const sp = SPECIES_CATALOG[Number(el("treeSpecies").value)];
    const capCm = Number(el("treeCap").value);
    const heightM = Number(el("treeHeight").value);
    if (!capCm || !heightM) return alert("Informe CAP (cm) e Altura (m).");
    const dapCm = capToDap(capCm);
    const basalM2 = calcBasalAreaM2(dapCm);
    const volM3 = calcTreeVolumeM3(dapCm, heightM);
    const pos = lastGps || viewer.map.getCenter();
    const lat = pos.lat;
    const lon = pos.lon ?? pos.lng;
    const item = { ...sp, capCm, dapCm, heightM, basalM2, volM3, lat, lon };
    trees.push(item);
    viewer.addWaypoint(lat, lon, `A${trees.length}: ${sp.popular} (DAP ${dapCm.toFixed(1)}cm)`);
    el("treeSummary").textContent = `${trees.length} árvore(s) • Última: DAP ${dapCm.toFixed(1)} cm | Vol ${volM3.toFixed(4)} m³`;
  };

  sigPad = initSignaturePad(el("sigCanvas"));
  el("btnClearSig").onclick = () => sigPad.clear();
  el("btnOpenReport").onclick = () =>
    openOfficialA4Report({
      project: getProject(),
      zoneInfo: getActiveZone(),
      trees,
      checklist,
      photos,
      signatureDataUrl: sigPad.toDataUrl(),
    });

  populateSpecies();
  renderChecklist();

  return {
    onGpsUpdate(gps) {
      lastGps = gps;
      updateNavigation();
    },
    syncTargets(project) {
      const sel = el("navTargetSelect");
      sel.innerHTML = "<option value=''>Selecione vértice alvo...</option>";
      (project?.vertices || []).forEach((v) => {
        sel.add(new Option(`${v.label} (${v.featureName})`, `${v.utm.easting},${v.utm.northing}`));
      });
    },
  };
}
