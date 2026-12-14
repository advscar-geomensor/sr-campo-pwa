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
