import { importGeoFile, recomputeProject } from "./kml-importer.js";
import { saveProject } from "./project-store.js";
import { getActiveZone } from "./utm-zone-manager.js";

export function renderKmlPage(host, ctx) {
  const proj = ctx.getProject();
  const projected = proj.kmlFeatures?.length ? recomputeProject(proj.kmlFeatures, proj.kmlName) : null;
  const t = projected?.totals;
  const z = getActiveZone();

  host.innerHTML = `
    <div class="page-sheet">
      <div class="page-header">
        <div><h3>KML / KMZ &amp; Vértices</h3><small class="mono" style="opacity:.7">${proj.farm} • UTM ${z.zone}${z.hemi} (${z.epsg})</small></div>
        <button id="pgClose" class="btn" type="button">Mapa</button>
      </div>
      <div class="page-content">
        <div id="kmlDrop" class="dropzone">
          <strong>Importar .KML ou .KMZ</strong>
          <div style="font-size:11px;opacity:.75;margin-top:4px">Detecta divisa de fusos UTM automaticamente</div>
          <input id="kmlFile" type="file" accept=".kml,.kmz" hidden />
        </div>
        ${z.extrapolated ? `<div class="pill pill-warn" style="border-radius:12px;padding:8px 10px">Aviso Técnico: vértices extrapolados para ${z.epsg}.</div>` : ""}
        <div class="metrics-grid">
          <div class="metric-item"><div class="metric-label">Área (ha)</div><div class="metric-val mono">${t ? t.hectares.toFixed(4) : "0.0000"} ha</div></div>
          <div class="metric-item"><div class="metric-label">Perímetro</div><div class="metric-val mono">${t ? t.perimeterM.toFixed(2) : "0.00"} m</div></div>
          <div class="metric-item"><div class="metric-label">Alq. Mineiro (4,84)</div><div class="metric-val mono">${t ? t.alqueireMineiro.toFixed(4) : "0.0000"} alq</div></div>
          <div class="metric-item"><div class="metric-label">Alq. Paulista (2,42)</div><div class="metric-val mono">${t ? t.alqueirePaulista.toFixed(4) : "0.0000"} alq</div></div>
        </div>
        <div class="card">
          <div style="font-size:12px;font-weight:600;margin-bottom:8px">Vértices (${projected?.vertices.length || 0}) — Toque para focar no mapa</div>
          <div id="kmlVerts" class="item-list"></div>
        </div>
      </div>
    </div>`;

  host.querySelector("#pgClose").onclick = () => ctx.closePage();
  const drop = host.querySelector("#kmlDrop");
  const input = host.querySelector("#kmlFile");
  drop.onclick = () => input.click();
  drop.ondragover = (e) => e.preventDefault();
  drop.ondrop = (e) => { e.preventDefault(); handle(e.dataTransfer.files[0]); };
  input.onchange = (e) => handle(e.target.files?.[0]);

  async function handle(file) {
    if (!file) return;
    try {
      const res = await importGeoFile(file);
      proj.kmlName = res.fileName;
      proj.kmlFeatures = res.features;
      proj.kmlTotals = res.totals;
      proj.activeZone = res.zoneInfo;
      await saveProject(proj);
      ctx.onProjectChanged(proj);
      ctx.viewer.renderKml(res, true);
      renderKmlPage(host, ctx);
    } catch (err) {
      alert(err.message);
    }
  }

  const list = host.querySelector("#kmlVerts");
  (projected?.vertices || []).forEach((v) => {
    const row = document.createElement("div");
    row.className = "item-row mono";
    row.style.cursor = "pointer";
    row.innerHTML = `<strong>${v.label}</strong><span>E ${v.utm.easting.toFixed(2)} | N ${v.utm.northing.toFixed(2)}</span>`;
    row.onclick = () => {
      ctx.closePage();
      ctx.viewer.flyTo(v.lat, v.lon, 18);
    };
    list.appendChild(row);
  });
}
