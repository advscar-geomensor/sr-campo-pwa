import { exportProjectJson } from "./project-store.js";
import { buildOfficialA4Html } from "./report-generator.js";
import { projectPoint } from "./utm-zone-manager.js";

const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function kmlWrap(name, body) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(name)}</name>${body}</Document></kml>`;
}

export function buildCroquiKml(project) {
  const pts = project.croquiPoints || [];
  const marks = pts
    .map((p) => {
      const u = projectPoint(p.lat, p.lon);
      return `<Placemark><name>${esc(p.code)}</name><description>${esc(p.pointType)} | Divisa: ${esc(p.boundaryType)} | Confr: ${esc(p.neighbor)} | E:${u.easting.toFixed(3)} N:${u.northing.toFixed(3)} (${u.epsg})</description><Point><coordinates>${p.lon.toFixed(7)},${p.lat.toFixed(7)},0</coordinates></Point></Placemark>`;
    })
    .join("");
  const line =
    pts.length >= 2
      ? `<Placemark><name>Poligonal Croqui</name><LineString><coordinates>${pts.map((p) => `${p.lon.toFixed(7)},${p.lat.toFixed(7)},0`).join(" ")}</coordinates></LineString></Placemark>`
      : "";
  return kmlWrap(`${project.farm} - Croqui`, `${marks}${line}`);
}

export function buildTreesKml(project) {
  const marks = (project.trees || [])
    .map(
      (t, i) =>
        `<Placemark><name>A${i + 1} - ${esc(t.popular)}</name><description>CAP:${t.capCm.toFixed(1)}cm DAP:${t.dapCm.toFixed(1)}cm Alt:${t.heightM.toFixed(1)}m Vol:${t.volM3.toFixed(4)}m3</description><Point><coordinates>${t.lon.toFixed(7)},${t.lat.toFixed(7)},0</coordinates></Point></Placemark>`
    )
    .join("");
  return kmlWrap(`${project.farm} - Arvores`, marks);
}

export function buildTrackKml(project) {
  const pts = project.trackPoints || [];
  const body =
    pts.length >= 2
      ? `<Placemark><name>Rastreio GPS</name><LineString><coordinates>${pts.map((p) => `${p.lon.toFixed(7)},${p.lat.toFixed(7)},0`).join(" ")}</coordinates></LineString></Placemark>`
      : "";
  return kmlWrap(`${project.farm} - Rastreio GPS`, body);
}

export function buildUnifiedKml(project) {
  const croqui = buildCroquiKml(project).replace(/^[\s\S]*?<Document>|<\/Document><\/kml>$/g, "");
  const trees = buildTreesKml(project).replace(/^[\s\S]*?<Document>|<\/Document><\/kml>$/g, "");
  const track = buildTrackKml(project).replace(/^[\s\S]*?<Document>|<\/Document><\/kml>$/g, "");
  return kmlWrap(`${project.farm} - Completo`, `<Folder><name>Croqui</name>${croqui}</Folder><Folder><name>Arvores</name>${trees}</Folder><Folder><name>Rastreio</name>${track}</Folder>`);
}

export function buildCroquiCsv(project) {
  const head = [
    `# SAMUEL REIS | Fazenda: ${project.farm} | Matricula: ${project.matricula || "-"}`,
    "Codigo;TipoPonto;Divisa;Confrontante;Easting_m;Northing_m;Lat;Lon;EPSG",
  ];
  const rows = (project.croquiPoints || []).map((p) => {
    const u = projectPoint(p.lat, p.lon);
    return [p.code, p.pointType, p.boundaryType, p.neighbor || "", u.easting.toFixed(3), u.northing.toFixed(3), p.lat.toFixed(7), p.lon.toFixed(7), u.epsg].join(";");
  });
  return [...head, ...rows].join("\n");
}

export function buildTreesCsv(project) {
  const head = [
    `# Inventario Florestal IEF-MG | Fazenda: ${project.farm}`,
    "ID;Popular;Cientifico;ProtegidaMG;CAP_cm;DAP_cm;Altura_m;AreaBasal_m2;Volume_m3;Lat;Lon",
  ];
  const rows = (project.trees || []).map((t, i) =>
    [`A${i + 1}`, t.popular, t.scientific, t.protectedMg ? "SIM" : "NAO", t.capCm.toFixed(1), t.dapCm.toFixed(1), t.heightM.toFixed(1), t.basalM2.toFixed(4), t.volM3.toFixed(4), t.lat.toFixed(7), t.lon.toFixed(7)].join(";")
  );
  return [...head, ...rows].join("\n");
}

export async function buildFullZipBlob(project, zoneInfo) {
  if (!window.JSZip) throw new Error("JSZip indisponível para gerar pacote ZIP.");
  const zip = new window.JSZip();
  zip.file("KML/croqui_pontos.kml", buildCroquiKml(project));
  zip.file("KML/arvores_ief.kml", buildTreesKml(project));
  zip.file("KML/rastreio_gps.kml", buildTrackKml(project));
  zip.file("KML/projeto_unificado.kml", buildUnifiedKml(project));
  zip.file("CSV/croqui_topografia.csv", buildCroquiCsv(project));
  zip.file("CSV/inventario_ief_mg.csv", buildTreesCsv(project));
  zip.file("Relatorio_Tecnico_A4.html", buildOfficialA4Html(project, zoneInfo));
  zip.file("backup_projeto.json", exportProjectJson(project));

  const allPhotos = [...(project.photos || []), ...(project.croquiPoints || []).flatMap((p) => p.photos || [])];
  allPhotos.forEach((ph, idx) => {
    const b64 = (ph.dataUrl || "").split(",")[1];
    if (b64) zip.file(`Fotos_Carimbadas/${idx + 1}_${ph.name || "foto.jpg"}`, b64, { base64: true });
  });
  return zip.generateAsync({ type: "blob" });
}

export function triggerDownload(filename, contentOrBlob, mime = "text/plain") {
  const blob = contentOrBlob instanceof Blob ? contentOrBlob : new Blob([contentOrBlob], { type: mime });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1200);
}
