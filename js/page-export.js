import {
  buildCroquiCsv,
  buildCroquiKml,
  buildFullZipBlob,
  buildTrackKml,
  buildTreesCsv,
  buildTreesKml,
  buildUnifiedKml,
  triggerDownload,
} from "./export-bundle.js";
import { exportProjectJson } from "./project-store.js";
import { openOfficialA4Report } from "./report-generator.js";
import { getActiveZone } from "./utm-zone-manager.js";

export function renderExportPage(host, ctx) {
  const proj = ctx.getProject();
  const z = getActiveZone();
  const slug = (proj.farm || "projeto").replace(/\s+/g, "_");
  const photoTotal = (proj.photos?.length || 0) + (proj.croquiPoints || []).reduce((s, p) => s + (p.photos?.length || 0), 0);

  host.innerHTML = `
    <div class="page-sheet">
      <div class="page-header">
        <div><h3>Exportar Peças Técnicas</h3><small style="opacity:.7">${proj.farm} • ${z.epsg}</small></div>
        <button id="pgClose" class="btn" type="button">Mapa</button>
      </div>
      <div class="page-content">
        <div class="card">
          <div class="mono" style="font-size:11px;margin-bottom:10px;opacity:.85">
            Croqui: ${proj.croquiPoints.length} pts | Árvores: ${proj.trees.length} | Trilha GPS: ${proj.trackPoints.length} pts | Fotos: ${photoTotal}
          </div>
          <button id="expZip" class="btn btn-primary" style="width:100%;min-height:48px" type="button">Baixar Pacote Completo (.ZIP)</button>
        </div>
        <div class="card">
          <div style="font-size:12px;font-weight:600;margin-bottom:8px">Peças Individuais</div>
          <div class="item-list">
            <button id="expA4" class="btn btn-topo" type="button">Relatório Técnico A4 Oficial (PDF/Imprimir)</button>
            <button id="expUnifiedKml" class="btn" type="button">KML Unificado (Croqui + Árvores + Rastreio)</button>
            <button id="expCroquiKml" class="btn" type="button">KML Pontos &amp; Divisas do Croqui</button>
            <button id="expTreesKml" class="btn" type="button">KML Árvores Isoladas (IEF-MG)</button>
            <button id="expTrackKml" class="btn" type="button">KML Rastreio GPS Contínuo</button>
            <button id="expCroquiCsv" class="btn" type="button">CSV Coordenadas Topografia (UTM)</button>
            <button id="expTreesCsv" class="btn" type="button">CSV Inventário Florestal (IEF-MG)</button>
            <button id="expJson" class="btn" type="button">Backup Completo do Projeto (.JSON)</button>
          </div>
        </div>
      </div>
    </div>`;

  host.querySelector("#pgClose").onclick = () => ctx.closePage();
  host.querySelector("#expZip").onclick = async () => {
    const btn = host.querySelector("#expZip");
    btn.textContent = "Empacotando .ZIP...";
    btn.disabled = true;
    try {
      const blob = await buildFullZipBlob(proj, z);
      triggerDownload(`${slug}_SR_CAMPO.zip`, blob, "application/zip");
    } catch (err) {
      alert(err.message);
    } finally {
      btn.textContent = "Baixar Pacote Completo (.ZIP)";
      btn.disabled = false;
    }
  };

  host.querySelector("#expA4").onclick = () => openOfficialA4Report(proj, z);
  host.querySelector("#expUnifiedKml").onclick = () => triggerDownload(`${slug}_completo.kml`, buildUnifiedKml(proj), "application/vnd.google-earth.kml+xml");
  host.querySelector("#expCroquiKml").onclick = () => triggerDownload(`${slug}_croqui.kml`, buildCroquiKml(proj), "application/vnd.google-earth.kml+xml");
  host.querySelector("#expTreesKml").onclick = () => triggerDownload(`${slug}_arvores.kml`, buildTreesKml(proj), "application/vnd.google-earth.kml+xml");
  host.querySelector("#expTrackKml").onclick = () => triggerDownload(`${slug}_rastreio.kml`, buildTrackKml(proj), "application/vnd.google-earth.kml+xml");
  host.querySelector("#expCroquiCsv").onclick = () => triggerDownload(`${slug}_croqui.csv`, buildCroquiCsv(proj), "text/csv");
  host.querySelector("#expTreesCsv").onclick = () => triggerDownload(`${slug}_arvores_ief.csv`, buildTreesCsv(proj), "text/csv");
  host.querySelector("#expJson").onclick = () => triggerDownload(`${slug}_backup.json`, exportProjectJson(proj), "application/json");
}
