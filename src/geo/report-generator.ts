import type { MediaAsset, Project, TrackPoint, ZoneInfo } from "../types/domain.ts";
import { calcAzimuthAndDist, formatAzimuthGms } from "./utm-math.ts";
import { projectPoint } from "./utm-zone-manager.ts";
import { summarizeInventory } from "./environmental-tools.ts";

const esc = (s: unknown): string =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function buildCroquiRows(project: Project): string {
  const pts = project.croquiPoints || [];
  if (!pts.length) return "<tr><td colspan='8'>Nenhum ponto de croqui lançado.</td></tr>";
  return pts
    .map((p, i) => {
      const u = projectPoint(p.lat, p.lon);
      let azStr = "—";
      let distStr = "—";
      if (i < pts.length - 1) {
        const nextU = projectPoint(pts[i + 1].lat, pts[i + 1].lon);
        const { az, dist } = calcAzimuthAndDist(u.easting, u.northing, nextU.easting, nextU.northing);
        azStr = formatAzimuthGms(az);
        distStr = `${dist.toFixed(2)} m`;
      }
      return `<tr><td><b>${esc(p.code)}</b></td><td>${esc(p.pointType)}</td><td>${esc(p.boundaryType)}</td><td>${esc(p.neighbor || "—")}</td><td>${u.easting.toFixed(3)}</td><td>${u.northing.toFixed(3)}</td><td>${azStr}</td><td>${distStr}</td></tr>`;
    })
    .join("");
}

function buildTreeRows(project: Project): string {
  const trees = project.trees || [];
  if (!trees.length) return "<tr><td colspan='6'>Nenhuma árvore registrada.</td></tr>";
  return trees
    .map(
      (t, i) =>
        `<tr><td>A${i + 1}</td><td>${esc(t.popular)} <em>(${esc(t.scientific)})</em>${t.protectedMg ? " <b>[PROTEGIDA MG]</b>" : ""}</td><td>${t.capCm.toFixed(1)}</td><td>${t.dapCm.toFixed(1)}</td><td>${t.heightM.toFixed(1)}</td><td>${t.volM3.toFixed(4)}</td></tr>`
    )
    .join("");
}

export async function buildOfficialA4Html(
  project: Project,
  zoneInfo: ZoneInfo,
  tracks: TrackPoint[] = [],
  media: MediaAsset[] = []
): Promise<string> {
  const t = project.kmlTotals;
  const areaHtml = t
    ? `<p><b>Poligonal (${esc(project.kmlName)}):</b> Plana UTM: <b>${t.hectares.toFixed(4)} ha</b> (${t.areaM2.toFixed(2)} m²) • Geodésica SIRGAS 2000: <b>${t.geodesicHectares.toFixed(4)} ha</b> | <b>Alq. MG (4,84):</b> ${t.alqueireMineiro.toFixed(4)} | <b>Alq. SP (2,42):</b> ${t.alqueirePaulista.toFixed(4)} | <b>Perímetro:</b> ${t.perimeterM.toFixed(2)} m</p>`
    : "<p>Sem poligonal importada.</p>";

  const checkHtml = (project.checklist || [])
    .map((c) => `<li><strong>[${esc(c.status)}]</strong> ${esc(c.title)}</li>`)
    .join("");

  const photoItems = await Promise.all(
    media.map(async (m) => {
      const url = await blobToDataUrl(m.blob);
      return `<div class="ph"><img src="${url}" alt="${esc(m.label)}"/><small>${esc(m.label)}</small></div>`;
    })
  );

  const inv = summarizeInventory(project.trees || []);
  const sigHtml = project.signatureDataUrl
    ? `<img src="${project.signatureDataUrl}" style="max-height:70px;border-bottom:1px solid #334155" alt="Assinatura"/>`
    : "<div style='height:50px;border-bottom:1px solid #334155;width:260px'></div>";

  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"/>
  <title>Relatório A4 — ${esc(project.farm)}</title>
  <style>
    @page{size:A4;margin:14mm}
    body{font-family:Inter,Arial,sans-serif;color:#334155;margin:0;font-size:11px;line-height:1.45}
    .hdr{background:#132B43;color:#F7F6F2;padding:14px 18px;border-bottom:3px solid #E87A24;display:flex;justify-content:space-between;align-items:center}
    .hdr h1{font-family:Montserrat,Arial,sans-serif;font-size:15px;margin:0}
    h2{font-family:Montserrat,Arial,sans-serif;color:#132B43;font-size:12px;border-left:4px solid #466B44;padding-left:8px;margin:14px 0 6px}
    table{width:100%;border-collapse:collapse;font-size:10px;margin-bottom:8px}
    th,td{border:1px solid #cbd5e1;padding:4px 6px;text-align:left}
    th{background:#F7F6F2;color:#132B43}
    .photos{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}
    .ph img{width:100%;border-radius:4px;border:1px solid #cbd5e1}
    .ftr{margin-top:18px;display:flex;justify-content:space-between;align-items:flex-end;border-top:1px solid #cbd5e1;padding-top:10px}
    @media print{.no-print{display:none}}
  </style></head><body>
  <div class="hdr">
    <div><h1>SAMUEL REIS — Geomensura &amp; Topografia</h1><small>Samuel Clemente Alves dos Reis | CFT-MG: 09848242600 | INCRA/SIGEF: OMOM</small></div>
    <div style="text-align:right"><small>${new Date().toLocaleString("pt-BR")}<br/>SIRGAS 2000 • Zona ${zoneInfo.zone}${zoneInfo.hemi} (${zoneInfo.epsg})</small></div>
  </div>
  <div class="no-print" style="margin:8px 0"><button onclick="window.print()">Imprimir / Salvar PDF</button></div>
  <h2>1. Identificação do Imóvel</h2>
  <p><b>Fazenda/Imóvel:</b> ${esc(project.farm)} | <b>Proprietário:</b> ${esc(project.owner || "—")} | <b>Matrícula:</b> ${esc(project.matricula || "—")} | <b>Município:</b> ${esc(project.city)}</p>
  ${areaHtml}
  <h2>2. Croqui Técnico — Pontos, Divisas e Azimutes</h2>
  <table><thead><tr><th>Código</th><th>Tipo</th><th>Divisa</th><th>Confrontante</th><th>E (m)</th><th>N (m)</th><th>Azimute</th><th>Distância</th></tr></thead><tbody>${buildCroquiRows(project)}</tbody></table>
  <h2>3. Inventário Florestal (IEF-MG)</h2>
  <p><b>Resumo:</b> ${inv.count} indivíduo(s) (${inv.protectedCount} protegida(s) MG) • Área Basal Total: ${inv.totalBasalM2.toFixed(4)} m² • Volume Total: ${inv.totalVolM3.toFixed(4)} m³</p>
  <table><thead><tr><th>ID</th><th>Espécie</th><th>CAP (cm)</th><th>DAP (cm)</th><th>Alt (m)</th><th>Vol (m³)</th></tr></thead><tbody>${buildTreeRows(project)}</tbody></table>
  <h2>4. Rastreio GPS &amp; Checklist Ambiental</h2>
  <p><b>Pontos na Trilha GPS:</b> ${tracks.length} registros.</p><ul>${checkHtml}</ul>
  ${photoItems.length ? `<h2>5. Registro Fotográfico Georreferenciado</h2><div class="photos">${photoItems.join("")}</div>` : ""}
  <div class="ftr"><div>${sigHtml}<br/><small>Assinatura / Responsável em Campo</small></div>
  <div style="text-align:right"><small>Uberaba/MG e Triângulo Mineiro<br/>(34) 9 9102-4033 • contato@samuelreisagrimensura.com.br</small></div></div>
  </body></html>`;
}

export async function openOfficialA4Report(
  project: Project,
  zoneInfo: ZoneInfo,
  tracks: TrackPoint[] = [],
  media: MediaAsset[] = []
): Promise<void> {
  const html = await buildOfficialA4Html(project, zoneInfo, tracks, media);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank");
  if (!win) {
    const a = Object.assign(document.createElement("a"), { href: url, download: `${project.farm.replace(/\s+/g, "_")}_Relatorio_A4.html` });
    a.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
