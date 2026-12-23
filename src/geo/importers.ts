import JSZip from "jszip";
import type { GeoFeature, LatLon, ProjectedGeoResult, ProjectedVertex } from "../types/domain.ts";
import { computePolygonMetrics, utmToLatLon } from "./utm-math.ts";
import { evaluatePointsZone, getActiveZone, projectAll } from "./utm-zone-manager.ts";

function parseCoordString(raw: string): LatLon[] {
  return raw
    .trim()
    .split(/\s+/)
    .map((tuple): LatLon | null => {
      const [lon, lat, alt = 0] = tuple.split(",").map(Number);
      return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon, alt } : null;
    })
    .filter((v): v is LatLon => v !== null);
}

function dedupeRing(coords: LatLon[]): LatLon[] {
  if (coords.length > 2) {
    const first = coords[0];
    const last = coords[coords.length - 1];
    if (Math.abs(first.lat - last.lat) < 1e-8 && Math.abs(first.lon - last.lon) < 1e-8) {
      return coords.slice(0, -1);
    }
  }
  return coords;
}

export function parseKmlDocument(kmlText: string): GeoFeature[] {
  const doc = new DOMParser().parseFromString(kmlText, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("XML KML inválido.");
  const features: GeoFeature[] = [];
  for (const pm of [...doc.getElementsByTagName("Placemark")]) {
    const name = pm.getElementsByTagName("name")[0]?.textContent?.trim() || "Feição";
    for (const poly of [...pm.getElementsByTagName("Polygon")]) {
      const outerEl = poly.getElementsByTagName("outerBoundaryIs")[0]?.getElementsByTagName("coordinates")[0]
        || poly.getElementsByTagName("coordinates")[0];
      if (!outerEl) continue;
      const coords = dedupeRing(parseCoordString(outerEl.textContent || ""));
      if (coords.length < 3) continue;
      const holes: LatLon[][] = [];
      for (const inner of [...poly.getElementsByTagName("innerBoundaryIs")]) {
        const cEl = inner.getElementsByTagName("coordinates")[0];
        if (!cEl) continue;
        const hCoords = dedupeRing(parseCoordString(cEl.textContent || ""));
        if (hCoords.length >= 3) holes.push(hCoords);
      }
      features.push({ type: "Polygon", name, coords, holes: holes.length ? holes : undefined });
    }
    for (const line of [...pm.getElementsByTagName("LineString")]) {
      const c = parseCoordString(line.getElementsByTagName("coordinates")[0]?.textContent || "");
      if (c.length >= 2) features.push({ type: "LineString", name, coords: c });
    }
    for (const pt of [...pm.getElementsByTagName("Point")]) {
      const c = parseCoordString(pt.getElementsByTagName("coordinates")[0]?.textContent || "");
      if (c.length >= 1) features.push({ type: "Point", name, coords: c });
    }
  }
  if (features.length === 0) throw new Error("Nenhuma geometria válida encontrada no KML.");
  return features;
}

export function parseGeoJsonDocument(raw: string): GeoFeature[] {
  const data = JSON.parse(raw);
  const items = data.type === "FeatureCollection" ? data.features : data.type === "Feature" ? [data] : [{ type: "Feature", properties: {}, geometry: data }];
  const features: GeoFeature[] = [];
  const toLL = (c: number[]): LatLon => ({ lat: c[1], lon: c[0], alt: c[2] || 0 });

  for (const item of items) {
    const g = item?.geometry;
    if (!g) continue;
    const name = String(item.properties?.name || item.properties?.nome || item.properties?.title || "Feição");
    if (g.type === "Polygon" && g.coordinates?.[0]) {
      const coords = dedupeRing(g.coordinates[0].map(toLL));
      const holes = g.coordinates.slice(1).map((r: number[][]) => dedupeRing(r.map(toLL))).filter((r: LatLon[]) => r.length >= 3);
      if (coords.length >= 3) features.push({ type: "Polygon", name, coords, holes: holes.length ? holes : undefined });
    } else if (g.type === "MultiPolygon") {
      for (const poly of g.coordinates || []) {
        if (!poly?.[0]) continue;
        const coords = dedupeRing(poly[0].map(toLL));
        const holes = poly.slice(1).map((r: number[][]) => dedupeRing(r.map(toLL))).filter((r: LatLon[]) => r.length >= 3);
        if (coords.length >= 3) features.push({ type: "Polygon", name, coords, holes: holes.length ? holes : undefined });
      }
    } else if (g.type === "LineString" && g.coordinates?.length >= 2) {
      features.push({ type: "LineString", name, coords: g.coordinates.map(toLL) });
    } else if (g.type === "Point" && g.coordinates?.length >= 2) {
      features.push({ type: "Point", name, coords: [toLL(g.coordinates)] });
    }
  }
  if (features.length === 0) throw new Error("Nenhuma geometria válida encontrada no GeoJSON.");
  return features;
}

export function parseGpxDocument(raw: string): GeoFeature[] {
  const doc = new DOMParser().parseFromString(raw, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("XML GPX inválido.");
  const features: GeoFeature[] = [];
  for (const wpt of [...doc.getElementsByTagName("wpt")]) {
    const lat = Number(wpt.getAttribute("lat"));
    const lon = Number(wpt.getAttribute("lon"));
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      const name = wpt.getElementsByTagName("name")[0]?.textContent?.trim() || "WPT";
      features.push({ type: "Point", name, coords: [{ lat, lon }] });
    }
  }
  for (const trk of [...doc.getElementsByTagName("trk")]) {
    const name = trk.getElementsByTagName("name")[0]?.textContent?.trim() || "Trilha GPX";
    const coords = [...trk.getElementsByTagName("trkpt")]
      .map((pt) => ({ lat: Number(pt.getAttribute("lat")), lon: Number(pt.getAttribute("lon")) }))
      .filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lon));
    if (coords.length >= 2) features.push({ type: "LineString", name, coords });
  }
  if (features.length === 0) throw new Error("Nenhum ponto ou trilha válida no GPX.");
  return features;
}

export function parseRtkCsvDocument(raw: string): GeoFeature[] {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  if (lines.length === 0) throw new Error("CSV vazio.");
  const sep = lines[0].includes(";") ? ";" : lines[0].includes("\t") ? "\t" : ",";
  const z = getActiveZone();
  const features: GeoFeature[] = [];

  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(sep).map((c) => c.trim().replace(/^"|"$/g, ""));
    if (i === 0 && cols.some((c) => /[a-zA-Z]{2,}/.test(c) && !/^-?\d/.test(c))) continue;
    const nums = cols.map((c) => Number(c.replace(",", "."))).filter((n) => Number.isFinite(n));
    if (nums.length < 2) continue;
    let latLon: LatLon | null = null;
    if (Math.abs(nums[0]) <= 90 && Math.abs(nums[1]) <= 180) {
      latLon = { lat: nums[0], lon: nums[1] };
    } else if (nums[0] > 100000 && nums[0] < 1000000 && nums[1] > 1000000) {
      latLon = utmToLatLon(nums[0], nums[1], z.zone, z.hemi);
    } else if (cols.length >= 3) {
      const a = Number(cols[1].replace(",", "."));
      const b = Number(cols[2].replace(",", "."));
      if (Number.isFinite(a) && Number.isFinite(b)) {
        latLon = a > 100000 && b > 1000000 ? utmToLatLon(a, b, z.zone, z.hemi) : { lat: a, lon: b };
      }
    }
    if (latLon) features.push({ type: "Point", name: cols[0] || `P${i + 1}`, coords: [latLon] });
  }
  if (features.length === 0) throw new Error("Nenhuma coordenada Lat/Lon ou UTM válida encontrada no CSV.");
  return features;
}

export async function extractGeoFeaturesFromFile(file: File): Promise<GeoFeature[]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".kml")) return parseKmlDocument(await file.text());
  if (lower.endsWith(".kmz")) {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const kmlName = Object.keys(zip.files).find((n) => n.toLowerCase().endsWith(".kml"));
    if (!kmlName) throw new Error("Arquivo KMZ não contém nenhum .kml.");
    return parseKmlDocument(await zip.files[kmlName].async("string"));
  }
  if (lower.endsWith(".geojson") || lower.endsWith(".json")) return parseGeoJsonDocument(await file.text());
  if (lower.endsWith(".gpx")) return parseGpxDocument(await file.text());
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) return parseRtkCsvDocument(await file.text());
  throw new Error("Formato não suportado. Use .kml, .kmz, .geojson, .gpx ou .csv.");
}

export async function importGeoFile(file: File): Promise<ProjectedGeoResult> {
  const features = await extractGeoFeaturesFromFile(file);
  const allCoords = features.flatMap((f) => [...f.coords, ...(f.holes?.flat() || [])]);
  await evaluatePointsZone(allCoords, file.name);
  return recomputeProject(features, file.name);
}

export function recomputeProject(features: GeoFeature[], fileName = "Levantamento"): ProjectedGeoResult {
  let vertexSeq = 1;
  const vertices: ProjectedVertex[] = [];
  let areaM2 = 0;
  let geodesicAreaM2 = 0;
  let perimeterM = 0;

  const projectedFeatures = features.map((f) => {
    const proj = projectAll(f.coords).map((pt) => {
      const label = `V${vertexSeq++}`;
      const item: ProjectedVertex = { ...pt, label, featureName: f.name };
      vertices.push(item);
      return item;
    });
    const utmHoles = (f.holes || []).map((h) => projectAll(h).map((p) => p.utm));
    const metrics = computePolygonMetrics(
      proj.map((p) => p.utm),
      f.type === "Polygon",
      utmHoles,
      f.coords,
      f.holes || []
    );
    areaM2 += metrics.areaM2;
    geodesicAreaM2 += metrics.geodesicAreaM2;
    perimeterM += metrics.perimeterM;
    return { ...f, vertices: proj, metrics };
  });

  const hectares = areaM2 / 10000;
  return {
    fileName,
    zoneInfo: getActiveZone(),
    features: projectedFeatures,
    vertices,
    totals: {
      areaM2,
      geodesicAreaM2,
      hectares,
      geodesicHectares: geodesicAreaM2 / 10000,
      alqueireMineiro: hectares / 4.84,
      alqueirePaulista: hectares / 2.42,
      perimeterM,
    },
  };
}
