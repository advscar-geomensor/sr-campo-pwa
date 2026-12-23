import { buildProjectDxf } from "../../geo/dxf-exporter.ts";
import {
  buildCroquiCsv,
  buildCroquiKml,
  buildFullZipBlob,
  buildTrackKml,
  buildTreesCsv,
  buildTreesKml,
  buildUnifiedKml,
  shareOrDownload,
} from "../../geo/export-bundle.ts";
import { openOfficialA4Report } from "../../geo/report-generator.ts";
import { getActiveZone } from "../../geo/utm-zone-manager.ts";
import { listProjectMedia } from "../../storage/media-store.ts";
import { exportProjectJson } from "../../storage/project-store.ts";
import type { AppContext } from "../context.ts";
import { showAlert, showToast } from "../dialogs.ts";
import { el } from "../dom.ts";

export async function renderExportPage(host: HTMLElement, ctx: AppContext): Promise<void> {
  const proj = ctx.getProject();
  const tracks = ctx.getTracks();
  const media = await listProjectMedia(proj.id);
  const z = getActiveZone();
  const slug = (proj.farm || "projeto").replace(/\s+/g, "_");

  const sheet = el("div", { className: "page-sheet" });
  const closeBtn = el("button", { className: "btn", text: "Mapa", attrs: { type: "button" } });
  closeBtn.onclick = () => ctx.closePage();

  const header = el("div", { className: "page-header" }, [
    el("div", {}, [
      el("h3", { text: "Exportar & Compartilhar", attrs: { tabindex: "-1" } }),
      el("small", { className: "mono", text: `${proj.farm} • ${z.epsg}`, attrs: { style: "opacity:.75" } }),
    ]),
    closeBtn,
  ]);

  const btnZip = el("button", { className: "btn btn-primary", text: "Compartilhar / Baixar Pacote (.ZIP)", attrs: { type: "button", style: "width:100%;min-height:48px" } });
  btnZip.onclick = async () => {
    btnZip.textContent = "Empacotando .ZIP...";
    btnZip.disabled = true;
    try {
      const blob = await buildFullZipBlob(proj, z, tracks, media);
      const mode = await shareOrDownload(`${slug}_SR_CAMPO.zip`, blob, "application/zip");
      showToast(mode === "shared" ? "Pacote compartilhado." : "Pacote .ZIP baixado.");
    } catch (err) {
      await showAlert("Exportação", (err as Error).message);
    } finally {
      btnZip.textContent = "Compartilhar / Baixar Pacote (.ZIP)";
      btnZip.disabled = false;
    }
  };

  const makeBtn = (label: string, cls: string, onClick: () => void) => {
    const b = el("button", { className: cls, text: label, attrs: { type: "button" } });
    b.onclick = onClick;
    return b;
  };

  const items = [
    makeBtn("CAD AutoCAD / QGIS (.DXF SIRGAS 2000)", "btn btn-topo", () => shareOrDownload(`${slug}_sirgas2000.dxf`, buildProjectDxf(proj, tracks), "application/dxf")),
    makeBtn("Relatório Técnico A4 Oficial (PDF/Imprimir)", "btn btn-topo", () => openOfficialA4Report(proj, z, tracks, media)),
    makeBtn("KML Unificado (Croqui + Árvores + Rastreio)", "btn", () => shareOrDownload(`${slug}_completo.kml`, buildUnifiedKml(proj, tracks), "application/vnd.google-earth.kml+xml")),
    makeBtn("KML Pontos & Divisas do Croqui", "btn", () => shareOrDownload(`${slug}_croqui.kml`, buildCroquiKml(proj), "application/vnd.google-earth.kml+xml")),
    makeBtn("KML Árvores Isoladas (IEF-MG)", "btn", () => shareOrDownload(`${slug}_arvores.kml`, buildTreesKml(proj), "application/vnd.google-earth.kml+xml")),
    makeBtn("KML Rastreio GPS Contínuo", "btn", () => shareOrDownload(`${slug}_rastreio.kml`, buildTrackKml(proj, tracks), "application/vnd.google-earth.kml+xml")),
    makeBtn("CSV Coordenadas Topografia (UTM + Fator k)", "btn", () => shareOrDownload(`${slug}_croqui.csv`, buildCroquiCsv(proj), "text/csv")),
    makeBtn("CSV Inventário Florestal (IEF-MG)", "btn", () => shareOrDownload(`${slug}_arvores_ief.csv`, buildTreesCsv(proj), "text/csv")),
    makeBtn("Backup Completo do Projeto (.JSON)", "btn", () => shareOrDownload(`${slug}_backup.json`, exportProjectJson(proj), "application/json")),
  ];

  const content = el("div", { className: "page-content" }, [
    el("div", { className: "card" }, [
      el("div", {
        className: "mono",
        text: `Croqui: ${proj.croquiPoints.length} pts | Árvores: ${proj.trees.length} | Trilha: ${tracks.length} pts | Fotos: ${media.length}`,
        attrs: { style: "font-size:11px;margin-bottom:10px;opacity:.85" },
      }),
      btnZip,
    ]),
    el("div", { className: "card" }, [
      el("div", { text: "Peças Técnicas Individuais", attrs: { style: "font-size:12px;font-weight:600;margin-bottom:8px" } }),
      el("div", { className: "item-list" }, items),
    ]),
  ]);

  sheet.append(header, content);
  host.replaceChildren(sheet);
}
