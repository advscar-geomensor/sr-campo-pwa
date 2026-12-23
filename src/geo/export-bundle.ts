import JSZip from "jszip";
import type { MediaAsset, Project, TrackPoint, ZoneInfo } from "../types/domain.ts";
import { buildProjectDxf } from "./dxf-exporter.ts";
import { buildOfficialA4Html } from "./report-generator.ts";
import { projectPoint } from "./utm-zone-manager.ts";

const esc = (s: unknown): string =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function kmlWrap(name: string, body: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(name)}</name>${body}</Document></kml>`;
}

export function buildCroquiKml(project: Project): string {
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

export function buildTreesKml(project: Project): string {
  const marks = (project.trees || [])
    .map(
      (t, i) =>
        `<Placemark><name>A${i + 1} - ${esc(t.popular)}</name><description>CAP:${t.capCm.toFixed(1)}cm DAP:${t.dapCm.toFixed(1)}cm Alt:${t.heightM.toFixed(1)}m Vol:${t.volM3.toFixed(4)}m3</description><Point><coordinates>${t.lon.toFixed(7)},${t.lat.toFixed(7)},0</coordinates></Point></Placemark>`
    )
    .join("");
  return kmlWrap(`${project.farm} - Arvores`, marks);
}

export function buildTrackKml(project: Project, tracks: TrackPoint[] = []): string {
  const body =
    tracks.length >= 2
      ? `<Placemark><name>Rastreio GPS</name><LineString><coordinates>${tracks.map((p) => `${p.lon.toFixed(7)},${p.lat.toFixed(7)},0`).join(" ")}</coordinates></LineString></Placemark>`
      : "";
  return kmlWrap(`${project.farm} - Rastreio GPS`, body);
}

export function buildUnifiedKml(project: Project, tracks: TrackPoint[] = []): string {
  const strip = (s: string) => s.replace(/^[\s\S]*?<Document>|<\/Document><\/kml>$/g, "");
  return kmlWrap(
    `${project.farm} - Completo`,
    `<Folder><name>Croqui</name>${strip(buildCroquiKml(project))}</Folder><Folder><name>Arvores</name>${strip(buildTreesKml(project))}</Folder><Folder><name>Rastreio</name>${strip(buildTrackKml(project, tracks))}</Folder>`
  );
}

export function buildCroquiCsv(project: Project): string {
  const head = [
    `# SAMUEL REIS | Fazenda: ${project.farm} | Matricula: ${project.matricula || "-"}`,
    "Codigo;TipoPonto;Divisa;Confrontante;Easting_m;Northing_m;Lat;Lon;EPSG;k_FatorEscala",
  ];
  const rows = (project.croquiPoints || []).map((p) => {
    const u = projectPoint(p.lat, p.lon);
    return [p.code, p.pointType, p.boundaryType, p.neighbor || "", u.easting.toFixed(3), u.northing.toFixed(3), p.lat.toFixed(7), p.lon.toFixed(7), u.epsg, u.scaleFactor.toFixed(7)].join(";");
  });
  return [...head, ...rows].join("\n");
}

export function buildTreesCsv(project: Project): string {
  const head = [
    `# Inventario Florestal IEF-MG | Fazenda: ${project.farm}`,
    "ID;Popular;Cientifico;ProtegidaMG;CAP_cm;DAP_cm;Altura_m;FatorForma;AreaBasal_m2;Volume_m3;Lat;Lon",
  ];
  const rows = (project.trees || []).map((t, i) =>
    [`A${i + 1}`, t.popular, t.scientific, t.protectedMg ? "SIM" : "NAO", t.capCm.toFixed(1), t.dapCm.toFixed(1), t.heightM.toFixed(1), (t.formFactor || 0.5).toFixed(2), t.basalM2.toFixed(4), t.volM3.toFixed(4), t.lat.toFixed(7), t.lon.toFixed(7)].join(";")
  );
  return [...head, ...rows].join("\n");
}

export async function buildFullZipBlob(
  project: Project,
  zoneInfo: ZoneInfo,
  tracks: TrackPoint[] = [],
  media: MediaAsset[] = []
): Promise<Blob> {
  const zip = new JSZip();
  zip.file("CAD/levantamento_sirgas2000.dxf", buildProjectDxf(project, tracks));
  zip.file("KML/croqui_pontos.kml", buildCroquiKml(project));
  zip.file("KML/arvores_ief.kml", buildTreesKml(project));
  zip.file("KML/rastreio_gps.kml", buildTrackKml(project, tracks));
  zip.file("KML/projeto_unificado.kml", buildUnifiedKml(project, tracks));
  zip.file("CSV/croqui_topografia.csv", buildCroquiCsv(project));
  zip.file("CSV/inventario_ief_mg.csv", buildTreesCsv(project));
  zip.file("Relatorio_Tecnico_A4.html", await buildOfficialA4Html(project, zoneInfo, tracks, media));
  zip.file("backup_projeto.json", JSON.stringify({ project, tracks }, null, 2));

  media.forEach((ph, idx) => {
    zip.file(`Fotos_Carimbadas/${idx + 1}_${ph.name || "foto.jpg"}`, ph.blob);
  });
  return zip.generateAsync({ type: "blob" });
}

export function triggerDownload(filename: string, contentOrBlob: Blob | string, mime = "text/plain"): void {
  const blob = contentOrBlob instanceof Blob ? contentOrBlob : new Blob([contentOrBlob], { type: mime });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

export async function shareOrDownload(filename: string, contentOrBlob: Blob | string, mime = "text/plain"): Promise<"shared" | "downloaded"> {
  const blob = contentOrBlob instanceof Blob ? contentOrBlob : new Blob([contentOrBlob], { type: mime });
  const file = new File([blob], filename, { type: mime });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ title: filename, files: [file] });
      return "shared";
    } catch (err) {
      if ((err as Error).name === "AbortError") return "shared";
    }
  }
  triggerDownload(filename, blob, mime);
  return "downloaded";
}
