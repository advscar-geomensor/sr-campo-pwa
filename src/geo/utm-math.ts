import type { Hemisphere, LatLon, PolygonMetrics, UtmCoord } from "../types/domain.ts";

const A = 6378137.0;
const F = 1 / 298.257222101; // SIRGAS 2000 (GRS80)
const K0 = 0.9996;
const E2 = 2 * F - F * F;
const EP2 = E2 / (1 - E2);
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const EARTH_AUTHALIC_R = 6371007.181; // GRS80 authalic radius (m)

export function naturalZoneFromLon(lon: number): number {
  return Math.max(1, Math.min(60, Math.floor((lon + 180) / 6) + 1));
}

export function centralMeridianDeg(zone: number): number {
  return (zone - 1) * 6 - 180 + 3;
}

export function epsgForZone(zone: number, hemi: Hemisphere = "S"): string {
  if (hemi === "S" && zone >= 17 && zone <= 25) return `EPSG:${31960 + zone}`;
  if (hemi === "N" && zone >= 11 && zone <= 22) return `EPSG:${31954 + zone}`;
  return hemi === "S" ? `EPSG:${32700 + zone}` : `EPSG:${32600 + zone}`;
}

export function distanceToBoundaryDeg(lon: number): number {
  const mod = (((lon + 180) % 6) + 6) % 6;
  return Math.min(mod, 6 - mod);
}

export function nearestBoundaryMeridian(lon: number): number {
  return Math.round((lon + 180) / 6) * 6 - 180;
}

export function latLonToUtm(lat: number, lon: number, forcedZone: number | null = null): UtmCoord {
  const naturalZone = naturalZoneFromLon(lon);
  const zone = forcedZone ?? naturalZone;
  const hemi: Hemisphere = lat < 0 ? "S" : "N";
  const latRad = lat * DEG2RAD;
  const lonRad = lon * DEG2RAD;
  const lon0 = centralMeridianDeg(zone) * DEG2RAD;

  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const tanLat = Math.tan(latRad);
  const N = A / Math.sqrt(1 - E2 * sinLat * sinLat);
  const T = tanLat * tanLat;
  const C = EP2 * cosLat * cosLat;
  const dLon = lonRad - lon0;
  const Acoef = cosLat * dLon;

  const M =
    A *
    ((1 - E2 / 4 - (3 * E2 * E2) / 64 - (5 * E2 ** 3) / 256) * latRad -
      ((3 * E2) / 8 + (3 * E2 * E2) / 32 + (45 * E2 ** 3) / 1024) * Math.sin(2 * latRad) +
      ((15 * E2 * E2) / 256 + (45 * E2 ** 3) / 1024) * Math.sin(4 * latRad) -
      ((35 * E2 ** 3) / 3072) * Math.sin(6 * latRad));

  const easting =
    500000 +
    K0 * N * (Acoef + ((1 - T + C) * Acoef ** 3) / 6 + ((5 - 18 * T + T * T + 72 * C - 58 * EP2) * Acoef ** 5) / 120);

  let northing =
    K0 *
    (M +
      N *
        tanLat *
        ((Acoef * Acoef) / 2 +
          ((5 - T + 9 * C + 4 * C * C) * Acoef ** 4) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * EP2) * Acoef ** 6) / 720));

  if (lat < 0) northing += 10000000;

  const scaleFactor = K0 * (1 + ((1 + C) * Acoef * Acoef) / 2 + ((5 - 4 * T + 42 * C + 13 * C * C - 28 * EP2) * Acoef ** 4) / 24);
  const convergenceRad =
    sinLat * dLon + ((sinLat * cosLat * cosLat * (1 + 3 * C + 2 * C * C)) * dLon ** 3) / 3;

  return {
    easting,
    northing,
    zone,
    naturalZone,
    hemi,
    epsg: epsgForZone(zone, hemi),
    extrapolated: zone !== naturalZone,
    scaleFactor,
    convergenceDeg: convergenceRad * RAD2DEG,
  };
}

function ringSignedAreaUtm(pts: Array<{ easting: number; northing: number }>): number {
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    area2 += pts[i].easting * pts[j].northing - pts[j].easting * pts[i].northing;
  }
  return Math.abs(area2) / 2;
}

function ringPerimeterUtm(pts: Array<{ easting: number; northing: number }>, closed: boolean): number {
  let p = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    p += Math.hypot(pts[i + 1].easting - pts[i].easting, pts[i + 1].northing - pts[i].northing);
  }
  if (closed && pts.length >= 3) {
    p += Math.hypot(pts[0].easting - pts[pts.length - 1].easting, pts[0].northing - pts[pts.length - 1].northing);
  }
  return p;
}

function ringGeodesicAreaM2(ring: LatLon[]): number {
  if (ring.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % ring.length];
    const lon1 = p1.lon * DEG2RAD;
    const lon2 = p2.lon * DEG2RAD;
    const lat1 = p1.lat * DEG2RAD;
    const lat2 = p2.lat * DEG2RAD;
    sum += (lon2 - lon1) * (2 + Math.sin(lat1) + Math.sin(lat2));
  }
  return Math.abs((sum * EARTH_AUTHALIC_R * EARTH_AUTHALIC_R) / 2);
}

export function computeGeodesicAreaM2(outer: LatLon[], holes: LatLon[][] = []): number {
  const base = ringGeodesicAreaM2(outer);
  const holesArea = holes.reduce((acc, h) => acc + ringGeodesicAreaM2(h), 0);
  return Math.max(0, base - holesArea);
}

export function computePolygonMetrics(
  utmPoints: Array<{ easting: number; northing: number }>,
  closed = true,
  utmHoles: Array<Array<{ easting: number; northing: number }>> = [],
  outerLatLon: LatLon[] = [],
  holesLatLon: LatLon[][] = []
): PolygonMetrics {
  if (!utmPoints || utmPoints.length < 2) {
    return {
      areaM2: 0, geodesicAreaM2: 0, hectares: 0, geodesicHectares: 0,
      alqueireMineiro: 0, alqueirePaulista: 0, perimeterM: 0,
    };
  }
  let perimeterM = ringPerimeterUtm(utmPoints, closed);
  let areaM2 = closed && utmPoints.length >= 3 ? ringSignedAreaUtm(utmPoints) : 0;
  if (closed && utmHoles.length > 0) {
    for (const hole of utmHoles) {
      if (hole.length >= 3) {
        areaM2 = Math.max(0, areaM2 - ringSignedAreaUtm(hole));
        perimeterM += ringPerimeterUtm(hole, true);
      }
    }
  }
  const geodesicAreaM2 = closed && outerLatLon.length >= 3 ? computeGeodesicAreaM2(outerLatLon, holesLatLon) : 0;
  const hectares = areaM2 / 10000;
  return {
    areaM2,
    geodesicAreaM2,
    hectares,
    geodesicHectares: geodesicAreaM2 / 10000,
    alqueireMineiro: hectares / 4.84,
    alqueirePaulista: hectares / 2.42,
    perimeterM,
  };
}

export function utmToLatLon(easting: number, northing: number, zone: number, hemi: Hemisphere = "S"): LatLon {
  const x = easting - 500000;
  const y = hemi === "S" ? northing - 10000000 : northing;
  const lon0 = centralMeridianDeg(zone) * DEG2RAD;
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const mu = y / K0 / (A * (1 - E2 / 4 - (3 * E2 * E2) / 64 - (5 * E2 ** 3) / 256));
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 * e1) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu);

  const sinP = Math.sin(phi1);
  const cosP = Math.cos(phi1);
  const tanP = Math.tan(phi1);
  const N1 = A / Math.sqrt(1 - E2 * sinP * sinP);
  const T1 = tanP * tanP;
  const C1 = EP2 * cosP * cosP;
  const R1 = (A * (1 - E2)) / (1 - E2 * sinP * sinP) ** 1.5;
  const D = x / (N1 * K0);

  const latRad =
    phi1 -
    ((N1 * tanP) / R1) *
      ((D * D) / 2 -
        ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * EP2) * D ** 4) / 24 +
        ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * EP2 - 3 * C1 * C1) * D ** 6) / 720);

  const lonRad =
    lon0 +
    (D -
      ((1 + 2 * T1 + C1) * D ** 3) / 6 +
      ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * EP2 + 24 * T1 * T1) * D ** 5) / 120) /
      cosP;

  return { lat: latRad * RAD2DEG, lon: lonRad * RAD2DEG };
}

export function formatDms(deg: number, isLat = true): string {
  if (!Number.isFinite(deg)) return "—";
  const hemi = isLat ? (deg >= 0 ? "N" : "S") : deg >= 0 ? "E" : "W";
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const mFloat = (abs - d) * 60;
  let m = Math.floor(mFloat);
  let s = (mFloat - m) * 60;
  if (s >= 59.99995) { s = 0; m += 1; }
  return `${String(d).padStart(2, "0")}°${String(m).padStart(2, "0")}'${s.toFixed(2).padStart(5, "0")}"${hemi}`;
}

export function parseAngleToDeg(raw: string | number): number {
  const str = String(raw ?? "").trim().replace(/,/g, ".");
  if (!str) return NaN;
  if (/^-?\d+(\.\d+)?$/.test(str)) return parseFloat(str);
  const nums = str.match(/-?\d+(\.\d+)?/g);
  if (!nums) return NaN;
  const [d = 0, m = 0, s = 0] = nums.map(Number);
  const neg = d < 0 || /[SWO]/i.test(str);
  return (neg ? -1 : 1) * (Math.abs(d) + m / 60 + s / 3600);
}

export function formatAzimuthGms(deg: number): string {
  if (!Number.isFinite(deg)) return "—";
  const norm = ((deg % 360) + 360) % 360;
  let d = Math.floor(norm);
  const mF = (norm - d) * 60;
  let m = Math.floor(mF);
  let s = Math.round((mF - m) * 60);
  if (s === 60) { s = 0; m += 1; }
  if (m === 60) { m = 0; d = (d + 1) % 360; }
  return `${String(d).padStart(3, "0")}°${String(m).padStart(2, "0")}'${String(s).padStart(2, "0")}"`;
}

export function calcAzimuthAndDist(e1: number, n1: number, e2: number, n2: number): { az: number; dist: number } {
  const de = e2 - e1;
  const dn = n2 - n1;
  let az = (Math.atan2(de, dn) * 180) / Math.PI;
  if (az < 0) az += 360;
  return { az, dist: Math.hypot(de, dn) };
}
