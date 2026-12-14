import {
  distanceToBoundaryDeg,
  epsgForZone,
  latLonToUtm,
  naturalZoneFromLon,
  nearestBoundaryMeridian,
} from "./utm-math.js";

const BOUNDARY_THRESHOLD_DEG = 0.25; // ~25 km da linha de divisa

const state = {
  activeZone: 23,
  hemi: "S",
  extrapolated: false,
  lastAlertKey: "",
  listeners: new Set(),
};

export function getActiveZone() {
  return {
    zone: state.activeZone,
    hemi: state.hemi,
    epsg: epsgForZone(state.activeZone, state.hemi),
    extrapolated: state.extrapolated,
  };
}

export function onZoneChange(fn) {
  state.listeners.add(fn);
  return () => state.listeners.delete(fn);
}

export function setActiveZone(zone, hemi = "S", extrapolated = false) {
  state.activeZone = Number(zone);
  state.hemi = hemi;
  state.extrapolated = extrapolated;
  const info = getActiveZone();
  state.listeners.forEach((fn) => fn(info));
  return info;
}

export function projectPoint(lat, lon) {
  return latLonToUtm(lat, lon, state.activeZone);
}

export function projectAll(points) {
  return points.map((pt) => ({
    ...pt,
    utm: latLonToUtm(pt.lat, pt.lon, state.activeZone),
  }));
}

function summarizeZones(points) {
  const counts = new Map();
  let minDist = Infinity;
  let nearestMeridian = -48;

  for (const pt of points) {
    const z = naturalZoneFromLon(pt.lon);
    counts.set(z, (counts.get(z) || 0) + 1);
    const d = distanceToBoundaryDeg(pt.lon);
    if (d < minDist) {
      minDist = d;
      nearestMeridian = nearestBoundaryMeridian(pt.lon);
    }
  }
  return { counts, minDist, nearestMeridian };
}

function buildAdjacentZones(points, nearestMeridian) {
  const zones = new Set(points.map((p) => naturalZoneFromLon(p.lon)));
  if (zones.size < 2) {
    zones.add(naturalZoneFromLon(nearestMeridian - 0.1));
    zones.add(naturalZoneFromLon(nearestMeridian + 0.1));
  }
  return [...zones].sort((a, b) => a - b);
}

export function promptZoneChoice({ title, message, zones, counts, hemi = "S" }) {
  const modal = document.getElementById("utmModal");
  const titleEl = document.getElementById("utmModalTitle");
  const msgEl = document.getElementById("utmModalMessage");
  const optionsEl = document.getElementById("utmModalOptions");

  titleEl.textContent = title;
  msgEl.textContent = message;
  optionsEl.innerHTML = "";

  return new Promise((resolve) => {
    zones.forEach((z) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = z === state.activeZone ? "btn btn-primary" : "btn";
      const pts = counts.get(z) || 0;
      const epsg = epsgForZone(z, hemi);
      btn.innerHTML = `<span class="mono">Zona ${z}${hemi} (${epsg})</span><small>${pts} pts</small>`;
      btn.onclick = () => {
        modal.classList.add("hidden");
        const isExtrapolated = zones.some((other) => other !== z && (counts.get(other) || 0) > 0);
        resolve(setActiveZone(z, hemi, isExtrapolated));
      };
      optionsEl.appendChild(btn);
    });
    modal.classList.remove("hidden");
  });
}

export async function evaluatePointsZone(points, contextLabel = "Levantamento") {
  if (!points || points.length === 0) return getActiveZone();

  const { counts, minDist, nearestMeridian } = summarizeZones(points);
  const crossesZones = counts.size > 1;
  const nearBoundary = minDist <= BOUNDARY_THRESHOLD_DEG;
  const hemi = points[0].lat < 0 ? "S" : "N";

  if (!crossesZones && !nearBoundary) {
    const singleZone = [...counts.keys()][0];
    return setActiveZone(singleZone, hemi, false);
  }

  const zones = buildAdjacentZones(points, nearestMeridian);
  const alertKey = `${contextLabel}:${zones.join("-")}:${crossesZones}`;
  if (!crossesZones && state.lastAlertKey === alertKey) {
    return getActiveZone();
  }
  state.lastAlertKey = alertKey;

  const reason = crossesZones
    ? `${contextLabel} cruza ${counts.size} fusos UTM (divisa no meridiano ${nearestMeridian}°).`
    : `${contextLabel} está a ${(minDist * 111.3).toFixed(1)} km da divisa UTM (${nearestMeridian}°).`;

  return promptZoneChoice({
    title: "Divisa entre Zonas UTM Detectada",
    message: `${reason} Escolha em qual zona SIRGAS 2000 deseja trabalhar e extrapolar todos os cálculos:`,
    zones,
    counts,
    hemi,
  });
}
