import type { Hemisphere, LatLon, ZoneInfo } from "../types/domain.ts";
import {
  distanceToBoundaryDeg,
  epsgForZone,
  latLonToUtm,
  naturalZoneFromLon,
  nearestBoundaryMeridian,
} from "./utm-math.ts";

const BOUNDARY_THRESHOLD_DEG = 0.25; // ~25 km

export interface ZonePromptRequest {
  title: string;
  message: string;
  zones: number[];
  counts: Map<number, number>;
  hemi: Hemisphere;
  currentZone: number;
}

type ZonePromptHandler = (req: ZonePromptRequest) => Promise<number | null>;

const state = {
  activeZone: 23,
  hemi: "S" as Hemisphere,
  extrapolated: false,
  lastAlertKey: "",
  listeners: new Set<(info: ZoneInfo) => void>(),
  promptHandler: null as ZonePromptHandler | null,
};

export function registerZonePromptHandler(fn: ZonePromptHandler): void {
  state.promptHandler = fn;
}

export function getActiveZone(): ZoneInfo {
  return {
    zone: state.activeZone,
    hemi: state.hemi,
    epsg: epsgForZone(state.activeZone, state.hemi),
    extrapolated: state.extrapolated,
  };
}

export function onZoneChange(fn: (info: ZoneInfo) => void): () => void {
  state.listeners.add(fn);
  return () => state.listeners.delete(fn);
}

export function setActiveZone(zone: number, hemi: Hemisphere = "S", extrapolated = false): ZoneInfo {
  state.activeZone = Number(zone);
  state.hemi = hemi;
  state.extrapolated = extrapolated;
  const info = getActiveZone();
  state.listeners.forEach((fn) => fn(info));
  return info;
}

export function projectPoint(lat: number, lon: number) {
  return latLonToUtm(lat, lon, state.activeZone);
}

export function projectAll<T extends LatLon>(points: T[]) {
  return points.map((pt) => ({
    ...pt,
    utm: latLonToUtm(pt.lat, pt.lon, state.activeZone),
  }));
}

function summarizeZones(points: LatLon[]) {
  const counts = new Map<number, number>();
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

function buildAdjacentZones(points: LatLon[], nearestMeridian: number): number[] {
  const zones = new Set(points.map((p) => naturalZoneFromLon(p.lon)));
  if (zones.size < 2) {
    zones.add(naturalZoneFromLon(nearestMeridian - 0.1));
    zones.add(naturalZoneFromLon(nearestMeridian + 0.1));
  }
  return [...zones].sort((a, b) => a - b);
}

export async function evaluatePointsZone(points: LatLon[], contextLabel = "Levantamento"): Promise<ZoneInfo> {
  if (!points || points.length === 0) return getActiveZone();

  const { counts, minDist, nearestMeridian } = summarizeZones(points);
  const crossesZones = counts.size > 1;
  const nearBoundary = minDist <= BOUNDARY_THRESHOLD_DEG;
  const hemi: Hemisphere = points[0].lat < 0 ? "S" : "N";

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

  if (state.promptHandler) {
    const chosen = await state.promptHandler({
      title: "Divisa entre Zonas UTM Detectada",
      message: `${reason} Escolha em qual zona SIRGAS 2000 deseja trabalhar e extrapolar os cálculos:`,
      zones,
      counts,
      hemi,
      currentZone: state.activeZone,
    });
    if (chosen !== null) {
      const extrapolated = zones.some((other) => other !== chosen && (counts.get(other) || 0) > 0);
      return setActiveZone(chosen, hemi, extrapolated);
    }
  }
  return getActiveZone();
}
