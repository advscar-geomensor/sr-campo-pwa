const A = 6378137.0;
const F = 1 / 298.257222101; // SIRGAS 2000 (GRS80)
const K0 = 0.9996;
const E2 = 2 * F - F * F;
const EP2 = E2 / (1 - E2);
const DEG2RAD = Math.PI / 180;

export function naturalZoneFromLon(lon) {
  return Math.max(1, Math.min(60, Math.floor((lon + 180) / 6) + 1));
}

export function centralMeridianDeg(zone) {
  return (zone - 1) * 6 - 180 + 3;
}

export function epsgForZone(zone, hemi = "S") {
  if (hemi === "S" && zone >= 17 && zone <= 25) return `EPSG:${31960 + zone}`;
  if (hemi === "N" && zone >= 11 && zone <= 22) return `EPSG:${31954 + zone}`;
  return hemi === "S" ? `EPSG:${32700 + zone}` : `EPSG:${32600 + zone}`;
}

export function distanceToBoundaryDeg(lon) {
  const mod = (((lon + 180) % 6) + 6) % 6;
  return Math.min(mod, 6 - mod);
}

export function nearestBoundaryMeridian(lon) {
  return Math.round((lon + 180) / 6) * 6 - 180;
}

export function latLonToUtm(lat, lon, forcedZone = null) {
  const naturalZone = naturalZoneFromLon(lon);
  const zone = forcedZone ?? naturalZone;
  const hemi = lat < 0 ? "S" : "N";
  const latRad = lat * DEG2RAD;
  const lonRad = lon * DEG2RAD;
  const lon0 = centralMeridianDeg(zone) * DEG2RAD;

  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const tanLat = Math.tan(latRad);

  const N = A / Math.sqrt(1 - E2 * sinLat * sinLat);
  const T = tanLat * tanLat;
  const C = EP2 * cosLat * cosLat;
  const Acoef = cosLat * (lonRad - lon0);

  const M =
    A *
    ((1 - E2 / 4 - (3 * E2 * E2) / 64 - (5 * E2 ** 3) / 256) * latRad -
      ((3 * E2) / 8 + (3 * E2 * E2) / 32 + (45 * E2 ** 3) / 1024) * Math.sin(2 * latRad) +
      ((15 * E2 * E2) / 256 + (45 * E2 ** 3) / 1024) * Math.sin(4 * latRad) -
      ((35 * E2 ** 3) / 3072) * Math.sin(6 * latRad));

  const easting =
    500000 +
    K0 *
      N *
      (Acoef +
        ((1 - T + C) * Acoef ** 3) / 6 +
        ((5 - 18 * T + T * T + 72 * C - 58 * EP2) * Acoef ** 5) / 120);

  let northing =
    K0 *
    (M +
      N *
        tanLat *
        ((Acoef * Acoef) / 2 +
          ((5 - T + 9 * C + 4 * C * C) * Acoef ** 4) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * EP2) * Acoef ** 6) / 720));

  if (lat < 0) northing += 10000000;

  return {
    easting,
    northing,
    zone,
    naturalZone,
    hemi,
    epsg: epsgForZone(zone, hemi),
    extrapolated: zone !== naturalZone,
  };
}

export function computePolygonMetrics(utmPoints, closed = true) {
  if (!utmPoints || utmPoints.length < 2) {
    return { areaM2: 0, hectares: 0, alqueireMineiro: 0, alqueirePaulista: 0, perimeterM: 0 };
  }

  let perimeterM = 0;
  for (let i = 0; i < utmPoints.length - 1; i++) {
    const dx = utmPoints[i + 1].easting - utmPoints[i].easting;
    const dy = utmPoints[i + 1].northing - utmPoints[i].northing;
    perimeterM += Math.hypot(dx, dy);
  }
  if (closed && utmPoints.length >= 3) {
    const last = utmPoints[utmPoints.length - 1];
    const first = utmPoints[0];
    perimeterM += Math.hypot(first.easting - last.easting, first.northing - last.northing);
  }

  let area2 = 0;
  if (closed && utmPoints.length >= 3) {
    for (let i = 0; i < utmPoints.length; i++) {
      const j = (i + 1) % utmPoints.length;
      area2 += utmPoints[i].easting * utmPoints[j].northing;
      area2 -= utmPoints[j].easting * utmPoints[i].northing;
    }
  }
  const areaM2 = Math.abs(area2) / 2;
  const hectares = areaM2 / 10000;

  return {
    areaM2,
    hectares,
    alqueireMineiro: hectares / 4.84,
    alqueirePaulista: hectares / 2.42,
    perimeterM,
  };
}

export function utmToLatLon(easting, northing, zone, hemi = "S") {
  const x = easting - 500000;
  const y = hemi === "S" ? northing - 10000000 : northing;
  const lon0 = centralMeridianDeg(zone) * DEG2RAD;
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const mu = (y / K0) / (A * (1 - E2 / 4 - (3 * E2 * E2) / 64 - (5 * E2 ** 3) / 256));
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

  return { lat: latRad / DEG2RAD, lon: lonRad / DEG2RAD };
}

export function formatDms(deg, isLat = true) {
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

export function parseAngleToDeg(raw) {
  const str = String(raw ?? "").trim().replace(/,/g, ".");
  if (!str) return NaN;
  if (/^-?\d+(\.\d+)?$/.test(str)) return parseFloat(str);
  const nums = str.match(/-?\d+(\.\d+)?/g);
  if (!nums) return NaN;
  const [d = 0, m = 0, s = 0] = nums.map(Number);
  const neg = d < 0 || /[SWO]/i.test(str);
  return (neg ? -1 : 1) * (Math.abs(d) + m / 60 + s / 3600);
}

export function formatAzimuthGms(deg) {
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

export function calcAzimuthAndDist(e1, n1, e2, n2) {
  const de = e2 - e1;
  const dn = n2 - n1;
  let az = (Math.atan2(de, dn) * 180) / Math.PI;
  if (az < 0) az += 360;
  return { az, dist: Math.hypot(de, dn) };
}
