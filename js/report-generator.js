const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

function buildVerticesRows(project) {
  if (!project?.vertices?.length) return "<tr><td colspan='5'>Nenhum vértice KML/KMZ importado.</td></tr>";
  return project.vertices
    .map(
      (v) =>
        `<tr><td><strong>${esc(v.label)}</strong></td><td>${esc(v.featureName)}</td><td>${v.utm.easting.toFixed(3)}</td><td>${v.utm.northing.toFixed(3)}</td><td>${v.utm.zone}${v.utm.hemi} (${v.utm.epsg})</td></tr>`
    )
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

export function openOfficialA4Report({ project, zoneInfo, trees, checklist, photos, signatureDataUrl }) {
  const win = window.open("", "_blank");
  if (!win) return alert("Permita pop-ups para visualizar o Relatório A4 Oficial.");

  const t = project?.totals;
  const areaHtml = t
    ? `<p><b>Área:</b> ${t.hectares.toFixed(4)} ha (${t.areaM2.toFixed(2)} m²) | <b>Alq. Mineiro (4,84):</b> ${t.alqueireMineiro.toFixed(4)} | <b>Alq. Paulista (2,42):</b> ${t.alqueirePaulista.toFixed(4)} | <b>Perímetro:</b> ${t.perimeterM.toFixed(2)} m</p>`
    : "<p>Sem poligonal importada.</p>";

  const checkHtml = (checklist || [])
    .map((c) => `<li><strong>[${esc(c.status)}]</strong> ${esc(c.title)}</li>`)
    .join("");

  const photosHtml = (photos || [])
    .map((p) => `<div class="ph"><img src="${p.dataUrl}" alt="${esc(p.label)}"/><small>${esc(p.label)}</small></div>`)
    .join("");

  const sigHtml = signatureDataUrl
    ? `<img src="${signatureDataUrl}" style="max-height:70px;border-bottom:1px solid #334155" alt="Assinatura"/>`
    : "<div style='height:50px;border-bottom:1px solid #334155;width:260px'></div>";

  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"/>
  <title>Relatório Técnico A4 — SAMUEL REIS</title>
  <style>
    @page{size:A4;margin:14mm}
    body{font-family:Inter,Arial,sans-serif;color:#334155;margin:0;font-size:11px;line-height:1.45}
    .hdr{background:#132B43;color:#F7F6F2;padding:14px 18px;border-bottom:3px solid #E87A24;display:flex;justify-content:space-between;align-items:center}
    .hdr h1{font-family:Montserrat,Arial,sans-serif;font-size:15px;margin:0;letter-spacing:.03em}
    .hdr small{font-size:10px;opacity:.85}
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
  <h2>1. Resumo Geodésico (${esc(project?.fileName || "Levantamento de Campo")})</h2>
  ${areaHtml}
  <table><thead><tr><th>Vértice</th><th>Feição</th><th>Easting (m)</th><th>Northing (m)</th><th>Fuso / EPSG</th></tr></thead><tbody>${buildVerticesRows(project)}</tbody></table>
  <h2>2. Inventário Florestal (IEF-MG)</h2>
  <table><thead><tr><th>ID</th><th>Espécie</th><th>CAP (cm)</th><th>DAP (cm)</th><th>Alt (m)</th><th>Vol (m³)</th></tr></thead><tbody>${buildTreeRows(trees)}</tbody></table>
  <h2>3. Checklist Ambiental &amp; Fundiário</h2><ul>${checkHtml}</ul>
  ${photos?.length ? `<h2>4. Registro Fotográfico Georreferenciado</h2><div class="photos">${photosHtml}</div>` : ""}
  <div class="ftr"><div>${sigHtml}<br/><small>Assinatura / Responsável em Campo</small></div>
  <div style="text-align:right"><small>Uberaba/MG e Triângulo Mineiro<br/>(34) 9 9102-4033 • contato@samuelreisagrimensura.com.br</small></div></div>
  </body></html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}
