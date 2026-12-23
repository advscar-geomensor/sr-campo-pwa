import { importGeoFile, recomputeProject } from "../../geo/importers.ts";
import { getActiveZone } from "../../geo/utm-zone-manager.ts";
import { saveProject } from "../../storage/project-store.ts";
import type { AppContext } from "../context.ts";
import { showAlert, showToast } from "../dialogs.ts";
import { el } from "../dom.ts";

function metricCard(label: string, val: string): HTMLElement {
  return el("div", { className: "metric-item" }, [
    el("div", { className: "metric-label", text: label }),
    el("div", { className: "metric-val mono", text: val }),
  ]);
}

export function renderKmlPage(host: HTMLElement, ctx: AppContext): void {
  const proj = ctx.getProject();
  const projected = proj.kmlFeatures?.length ? recomputeProject(proj.kmlFeatures, proj.kmlName) : null;
  const t = projected?.totals;
  const z = getActiveZone();

  const sheet = el("div", { className: "page-sheet" });
  const closeBtn = el("button", { className: "btn", text: "Mapa", attrs: { type: "button" } });
  closeBtn.onclick = () => ctx.closePage();

  const header = el("div", { className: "page-header" }, [
    el("div", {}, [
      el("h3", { text: "Importar Geo & Vértices", attrs: { tabindex: "-1" } }),
      el("small", { className: "mono", text: `${proj.farm} • UTM ${z.zone}${z.hemi} (${z.epsg})`, attrs: { style: "opacity:.75" } }),
    ]),
    closeBtn,
  ]);

  const fileInput = el("input", { attrs: { type: "file", accept: ".kml,.kmz,.geojson,.json,.gpx,.csv,.txt", hidden: "" } }) as HTMLInputElement;
  const drop = el("div", { className: "dropzone" }, [
    el("strong", { text: "Importar .KML, .KMZ, .GeoJSON, .GPX ou .CSV RTK" }),
    el("div", { text: "Suporta polígonos com ilhas/buracos e divisa de fusos UTM", attrs: { style: "font-size:11px;opacity:.75;margin-top:4px" } }),
    fileInput,
  ]);

  const handle = async (file?: File) => {
    if (!file) return;
    try {
      const res = await importGeoFile(file);
      proj.kmlName = res.fileName;
      proj.kmlFeatures = res.features;
      proj.kmlTotals = res.totals;
      proj.activeZone = res.zoneInfo;
      await saveProject(proj);
      await ctx.onProjectChanged(proj, true);
      showToast(`${res.vertices.length} vértices importados.`);
      renderKmlPage(host, ctx);
    } catch (err) {
      await showAlert("Falha na Importação", (err as Error).message);
    }
  };

  drop.onclick = () => fileInput.click();
  drop.ondragover = (e) => e.preventDefault();
  drop.ondrop = (e) => { e.preventDefault(); handle(e.dataTransfer?.files[0]); };
  fileInput.onchange = () => handle(fileInput.files?.[0]);

  const btnOfflineBuffer = el("button", {
    className: "btn btn-topo",
    text: "⬇ Selecionar Mapa Offline ao Redor (+150 m)",
    attrs: { type: "button", ...(proj.kmlFeatures?.length ? {} : { disabled: "" }) },
  });
  btnOfflineBuffer.onclick = () => {
    try {
      ctx.boxCtrl.setBufferFromFeatures(proj.kmlFeatures, 150);
      ctx.openPage("offline");
    } catch (err) {
      showAlert("Offline", (err as Error).message);
    }
  };

  const vertsEl = el("div", { className: "item-list" });
  (projected?.vertices || []).forEach((v) => {
    const row = el("div", { className: "item-row mono", attrs: { style: "cursor:pointer" } }, [
      el("strong", { text: v.label }),
      el("span", { text: `E ${v.utm.easting.toFixed(2)} | N ${v.utm.northing.toFixed(2)} (k=${v.utm.scaleFactor.toFixed(6)})` }),
    ]);
    row.onclick = () => {
      ctx.closePage();
      ctx.viewer.flyTo(v.lat, v.lon, 18);
    };
    vertsEl.append(row);
  });

  const content = el("div", { className: "page-content" }, [
    drop,
    ...(z.extrapolated
      ? [el("div", { className: "pill pill-warn", text: `Aviso Técnico: vértices extrapolados para ${z.epsg}.`, attrs: { style: "border-radius:12px;padding:8px 10px" } })]
      : []),
    btnOfflineBuffer,
    el("div", { className: "metrics-grid" }, [
      metricCard("Área Plana UTM", t ? `${t.hectares.toFixed(4)} ha` : "0.0000 ha"),
      metricCard("Área Geodésica SIRGAS", t ? `${t.geodesicHectares.toFixed(4)} ha` : "0.0000 ha"),
      metricCard("Perímetro Total", t ? `${t.perimeterM.toFixed(2)} m` : "0.00 m"),
      metricCard("Alq. MG (4,84) / SP", t ? `${t.alqueireMineiro.toFixed(3)} / ${t.alqueirePaulista.toFixed(3)}` : "0.000"),
    ]),
    el("div", { className: "card" }, [
      el("div", { text: `Vértices (${projected?.vertices.length || 0}) — Toque para focar`, attrs: { style: "font-size:12px;font-weight:600;margin-bottom:8px" } }),
      vertsEl,
    ]),
  ]);

  sheet.append(header, content);
  host.replaceChildren(sheet);
}
