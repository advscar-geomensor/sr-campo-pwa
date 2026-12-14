import { computePolygonMetrics } from "./utm-math.js";
import { evaluatePointsZone, getActiveZone, projectAll } from "./utm-zone-manager.js";

function parseCoordString(raw) {
  return raw
    .trim()
    .split(/\s+/)
    .map((tuple) => {
      const [lon, lat, alt = 0] = tuple.split(",").map(Number);
      return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon, alt } : null;
    })
    .filter(Boolean);
}

function dedupeRing(coords) {
  if (coords.length > 2) {
    const first = coords[0];
    const last = coords[coords.length - 1];
    if (Math.abs(first.lat - last.lat) < 1e-8 && Math.abs(first.lon - last.lon) < 1e-8) {
      return coords.slice(0, -1);
    }
  }
  return coords;
}

export async function extractKmlText(file) {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".kml")) return await file.text();
  if (lower.endsWith(".kmz")) {
    if (!window.JSZip) throw new Error("JSZip indisponível para abrir KMZ.");
    const zip = await window.JSZip.loadAsync(await file.arrayBuffer());
    const kmlName = Object.keys(zip.files).find((n) => n.toLowerCase().endsWith(".kml"));
    if (!kmlName) throw new Error("Arquivo KMZ não contém nenhum .kml.");
    return await zip.files[kmlName].async("string");
  }
  throw new Error("Formato não suportado. Selecione .kml ou .kmz.");
}

export function parseKmlDocument(kmlText) {
  const doc = new DOMParser().parseFromString(kmlText, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("XML KML inválido.");

  const features = [];
  const placemarks = [...doc.getElementsByTagName("Placemark")];

  for (const pm of placemarks) {
    const name = pm.getElementsByTagName("name")[0]?.textContent?.trim() || "Feição";
    const polygons = [...pm.getElementsByTagName("Polygon")];
    const lines = [...pm.getElementsByTagName("LineString")];
    const points = [...pm.getElementsByTagName("Point")];

    for (const poly of polygons) {
      const coordEl = poly.getElementsByTagName("coordinates")[0];
      if (!coordEl) continue;
      const coords = dedupeRing(parseCoordString(coordEl.textContent));
      if (coords.length >= 3) features.push({ type: "Polygon", name, coords });
    }
    for (const line of lines) {
      const coordEl = line.getElementsByTagName("coordinates")[0];
      if (!coordEl) continue;
      const coords = parseCoordString(coordEl.textContent);
      if (coords.length >= 2) features.push({ type: "LineString", name, coords });
    }
    for (const pt of points) {
      const coordEl = pt.getElementsByTagName("coordinates")[0];
      if (!coordEl) continue;
      const coords = parseCoordString(coordEl.textContent);
      if (coords.length >= 1) features.push({ type: "Point", name, coords });
    }
  }
  if (features.length === 0) throw new Error("Nenhuma geometria válida encontrada no KML.");
  return features;
}

export async function importGeoFile(file) {
  const kmlText = await extractKmlText(file);
  const features = parseKmlDocument(kmlText);
  const allCoords = features.flatMap((f) => f.coords);
  await evaluatePointsZone(allCoords, file.name);
  return recomputeProject(features, file.name);
}

export function recomputeProject(features, fileName = "Levantamento") {
  let vertexSeq = 1;
  const vertices = [];
  let totalAreaM2 = 0;
  let totalPerimeterM = 0;

  const projectedFeatures = features.map((f) => {
    const proj = projectAll(f.coords).map((pt) => {
      const label = `V${vertexSeq++}`;
      const item = { ...pt, label, featureName: f.name };
      vertices.push(item);
      return item;
    });

    const utmOnly = proj.map((p) => p.utm);
    const closed = f.type === "Polygon";
    const metrics = computePolygonMetrics(utmOnly, closed);
    totalAreaM2 += metrics.areaM2;
    totalPerimeterM += metrics.perimeterM;
    return { ...f, vertices: proj, metrics };
  });

  const hectares = totalAreaM2 / 10000;
  return {
    fileName,
    zoneInfo: getActiveZone(),
    features: projectedFeatures,
    vertices,
    totals: {
      areaM2: totalAreaM2,
      hectares,
      alqueireMineiro: hectares / 4.84,
      alqueirePaulista: hectares / 2.42,
      perimeterM: totalPerimeterM,
    },
  };
}

export function exportVerticesCsv(project) {
  const z = project.zoneInfo;
  const header = [
    "# SAMUEL REIS - Geomensura & Topografia | CFT 09848242600 | INCRA/SIGEF: OMOM",
    `# Arquivo: ${project.fileName} | SIRGAS 2000 Zona ${z.zone}${z.hemi} (${z.epsg})`,
    "Vertice;Feicao;Easting_m;Northing_m;Latitude;Longitude;Zona;EPSG",
  ];
  const rows = project.vertices.map((v) =>
    [
      v.label,
      `"${v.featureName.replace(/"/g, "'")}"`,
      v.utm.easting.toFixed(3),
      v.utm.northing.toFixed(3),
      v.lat.toFixed(7),
      v.lon.toFixed(7),
      `${v.utm.zone}${v.utm.hemi}`,
      v.utm.epsg,
    ].join(";")
  );
  return [...header, ...rows].join("\n");
}

export function exportProjectKml(project) {
  const placemarks = project.vertices
    .map(
      (v) =>
        `<Placemark><name>${v.label}</name><description>E: ${v.utm.easting.toFixed(3)} m | N: ${v.utm.northing.toFixed(3)} m | ${v.utm.epsg}</description><Point><coordinates>${v.lon.toFixed(7)},${v.lat.toFixed(7)},0</coordinates></Point></Placemark>`
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${project.fileName}</name>${placemarks}</Document></kml>`;
}
