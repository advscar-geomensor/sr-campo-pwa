import { projectPoint } from "./utm-zone-manager.js";

const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function buildCroquiRows(points) {
  if (!points?.length) return "<tr><td colspan='6'>Nenhum ponto de croqui lançado.</td></tr>";
  return points
    .map((p) => {
      const u = projectPoint(p.lat, p.lon);
      return `<tr><td><b>${esc(p.code)}</b></td><td>${esc(p.pointType)}</td><td>${esc(p.boundaryType)}</td><td>${esc(p.neighbor || "—")}</td><td>${u.easting.toFixed(3)}</td><td>${u.northing.toFixed(3)}</td></tr>`;
    })
    .join("");
}

function buildTreeRows(trees) {
  if (!trees?.length) return "<tr><td colspan='6'>Nenhuma árvore registrada.</td></tr>";
  return trees
    .map(
      (t, i) =>
        `<tr><td>A${i + 1}</td><td>${esc(t.popular)} <em>(${esc(t.scientific)})</em>${t.protectedMg ? " <b>[PROTEGIDA MG]</b>" : ""}</td><td>${t.capCm.toFixed(1)}</td><td>${t.dapCm.toFixed(1)}</td><td>${t.heightM.toFixed(1)}</td><td>${t.volM3.toFixed(4)}</td></tr>`
    )
    .join("");
}

export function buildOfficialA4Html(project, zoneInfo) {
  const t = project.kmlTotals;
  const areaHtml = t
    ? `<p><b>Área KML (${esc(project.kmlName)}):</b> ${t.hectares.toFixed(4)} ha (${t.areaM2.toFixed(2)} m²) | <b>Alq. MG (4,84):</b> ${t.alqueireMineiro.toFixed(4)} | <b>Alq. SP (2,42):</b> ${t.alqueirePaulista.toFixed(4)} | <b>Perímetro:</b> ${t.perimeterM.toFixed(2)} m</p>`
    : "<p>Sem poligonal KML/KMZ importada.</p>";

  const checkHtml = (project.checklist || [])
    .map((c) => `<li><strong>[${esc(c.status)}]</strong> ${esc(c.title)}</li>`)
    .join("");

  const allPhotos = [
    ...(project.photos || []),
    ...(project.croquiPoints || []).flatMap((p) => p.photos || []),
  ];
  const photosHtml = allPhotos
    .map((p) => `<div class="ph"><img src="${p.dataUrl}" alt="${esc(p.label)}"/><small>${esc(p.label)}</small></div>`)
    .join("");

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
  <h2>2. Croqui Técnico — Pontos, Divisas e Confrontantes</h2>
  <table><thead><tr><th>Código</th><th>Tipo</th><th>Divisa</th><th>Confrontante</th><th>E (m)</th><th>N (m)</th></tr></thead><tbody>${buildCroquiRows(project.croquiPoints)}</tbody></table>
  <h2>3. Inventário Florestal (IEF-MG)</h2>
  <table><thead><tr><th>ID</th><th>Espécie</th><th>CAP (cm)</th><th>DAP (cm)</th><th>Alt (m)</th><th>Vol (m³)</th></tr></thead><tbody>${buildTreeRows(project.trees)}</tbody></table>
  <h2>4. Rastreio GPS &amp; Checklist Ambiental</h2>
  <p><b>Pontos na Trilha GPS:</b> ${(project.trackPoints || []).length} registros.</p><ul>${checkHtml}</ul>
  ${allPhotos.length ? `<h2>5. Registro Fotográfico Georreferenciado</h2><div class="photos">${photosHtml}</div>` : ""}
  <div class="ftr"><div>${sigHtml}<br/><small>Assinatura / Responsável em Campo</small></div>
  <div style="text-align:right"><small>Uberaba/MG e Triângulo Mineiro<br/>(34) 9 9102-4033 • contato@samuelreisagrimensura.com.br</small></div></div>
  </body></html>`;
}

export function openOfficialA4Report(project, zoneInfo) {
  const win = window.open("", "_blank");
  if (!win) return alert("Permita pop-ups para visualizar o Relatório A4.");
  win.document.open();
  win.document.write(buildOfficialA4Html(project, zoneInfo));
  win.document.close();
}
