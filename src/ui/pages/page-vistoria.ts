import { processFieldPhoto } from "../../field/camera-stamp.ts";
import { initSignaturePad } from "../../field/field-nav.ts";
import {
  calcBasalAreaM2,
  calcEquivalentDapFromStems,
  calcTreeVolumeM3,
  capToDap,
  SPECIES_CATALOG,
  summarizeInventory,
} from "../../geo/environmental-tools.ts";
import { shareOrDownload } from "../../geo/export-bundle.ts";
import { projectPoint } from "../../geo/utm-zone-manager.ts";
import { listProjectMedia, saveMediaAsset } from "../../storage/media-store.ts";
import { listCustomSpecies, saveCustomSpecies, saveProject } from "../../storage/project-store.ts";
import type { ChecklistStatus } from "../../types/domain.ts";
import type { AppContext } from "../context.ts";
import { showAlert, showPrompt, showToast } from "../dialogs.ts";
import { el } from "../dom.ts";

export async function renderVistoriaPage(host: HTMLElement, ctx: AppContext): Promise<void> {
  const proj = ctx.getProject();
  let coord = ctx.consumePendingCoord() || ctx.viewer.lastGps || null;
  const customSp = await listCustomSpecies();
  const catalog = [...SPECIES_CATALOG, ...customSp];
  const inv = summarizeInventory(proj.trees || []);

  const sheet = el("div", { className: "page-sheet" });
  const closeBtn = el("button", { className: "btn", text: "Mapa", attrs: { type: "button" } });
  closeBtn.onclick = () => ctx.closePage();

  const header = el("div", { className: "page-header" }, [
    el("div", {}, [
      el("h3", { text: "Vistoria & Árvores (IEF-MG)", attrs: { tabindex: "-1" } }),
      el("small", { className: "mono", text: `${inv.count} árv. (${inv.protectedCount} prot.) • ${inv.totalVolM3.toFixed(3)} m³`, attrs: { style: "opacity:.75" } }),
    ]),
    closeBtn,
  ]);

  const coordPill = el("div", { className: "pill mono", attrs: { style: "margin-bottom:8px" } });
  const syncCoord = () => {
    if (!coord) { coordPill.textContent = "Sem coordenada — toque no mapa ou use GPS"; return; }
    const u = projectPoint(coord.lat, coord.lon);
    coordPill.textContent = `E ${u.easting.toFixed(2)} N ${u.northing.toFixed(2)} (${u.epsg})`;
  };
  syncCoord();

  const btnTap = el("button", { className: "btn btn-topo", text: "Toque no Mapa", attrs: { type: "button" } });
  const btnGps = el("button", { className: "btn", text: "GPS Atual", attrs: { type: "button" } });
  const btnNewSp = el("button", { className: "btn", text: "+ Espécie", attrs: { type: "button" } });
  btnTap.onclick = () => ctx.requestMapPick("vistoria", "Toque no mapa para marcar a árvore");
  btnGps.onclick = () => {
    if (!ctx.viewer.lastGps) return showAlert("GPS", "Ative o GPS na página GPS primeiro.");
    coord = { lat: ctx.viewer.lastGps.lat, lon: ctx.viewer.lastGps.lon };
    syncCoord();
  };
  btnNewSp.onclick = async () => {
    const popular = await showPrompt("Nova Espécie", "Nome popular da espécie:", "", "Ex: Jacarandá");
    if (!popular) return;
    const scientific = (await showPrompt("Nome Científico", "Informe o nome científico (opcional):", "")) || "Espécie local";
    await saveCustomSpecies({ popular, scientific, protectedMg: false, note: "Espécie customizada", defaultFormFactor: 0.5 });
    renderVistoriaPage(host, ctx);
  };

  const spSel = el("select", { className: "select-glass", attrs: { style: "margin-bottom:6px" } },
    catalog.map((s, i) => el("option", { text: `${s.popular} (${s.scientific})${s.protectedMg ? " ★" : ""}`, attrs: { value: String(i) } }))
  ) as HTMLSelectElement;
  const alertPill = el("div", { className: "pill pill-warn hidden", attrs: { style: "margin-bottom:8px" } });

  const capIn = el("input", { className: "input-glass", attrs: { placeholder: "CAP(s) cm (ex: 85 ou 60,45)" } }) as HTMLInputElement;
  const altIn = el("input", { className: "input-glass", attrs: { type: "number", step: "0.1", placeholder: "Altura (m)" } }) as HTMLInputElement;
  const ffIn = el("input", { className: "input-glass", attrs: { type: "number", step: "0.01", value: "0.50", placeholder: "Fator forma" } }) as HTMLInputElement;
  const calcOut = el("div", { className: "mono", text: "DAP: -- | Basal: -- | Vol: --", attrs: { style: "font-size:11px;margin-bottom:8px;opacity:.85" } });

  const parseCaps = () => capIn.value.split(/[,;/\s]+/).map((n) => Number(n.replace(",", "."))).filter((n) => Number.isFinite(n) && n > 0);
  const updateCalc = () => {
    const caps = parseCaps();
    const alt = Number(altIn.value);
    const ff = Number(ffIn.value) || 0.5;
    const { eqDapCm, totalBasalM2 } = calcEquivalentDapFromStems(caps);
    const vol = totalBasalM2 * (Number.isFinite(alt) && alt > 0 ? alt : 0) * ff;
    calcOut.textContent = `DAP eq: ${eqDapCm.toFixed(1)} cm | Basal: ${totalBasalM2.toFixed(4)} m² | Vol: ${vol.toFixed(4)} m³`;
  };
  spSel.onchange = () => {
    const sp = catalog[Number(spSel.value)];
    alertPill.classList.toggle("hidden", !sp?.protectedMg);
    alertPill.textContent = sp?.protectedMg ? `⚠ ${sp.note}` : "";
    if (sp?.defaultFormFactor) ffIn.value = String(sp.defaultFormFactor);
    updateCalc();
  };
  spSel.onchange(new Event("change"));
  capIn.oninput = updateCalc;
  altIn.oninput = updateCalc;
  ffIn.oninput = updateCalc;

  const btnAddTree = el("button", { className: "btn btn-primary", text: `Registrar Árvore (${proj.trees.length})`, attrs: { type: "button", style: "width:100%" } });
  btnAddTree.onclick = async () => {
    const caps = parseCaps();
    const heightM = Number(altIn.value);
    if (caps.length === 0 || !heightM) return showAlert("Campos obrigatórios", "Informe ao menos um CAP (cm) e a Altura (m).");
    const pos = coord || { lat: ctx.viewer.map.getCenter().lat, lon: ctx.viewer.map.getCenter().lng };
    const sp = catalog[Number(spSel.value)];
    const ff = Number(ffIn.value) || 0.5;
    const { eqDapCm, totalBasalM2 } = calcEquivalentDapFromStems(caps);
    const capTotal = caps.reduce((a, b) => a + b, 0);
    proj.trees.push({
      id: `tr-${Date.now()}`,
      popular: sp.popular,
      scientific: sp.scientific,
      protectedMg: sp.protectedMg,
      note: sp.note,
      capCm: caps.length === 1 ? caps[0] : capTotal,
      dapCm: caps.length === 1 ? capToDap(caps[0]) : eqDapCm,
      stemsCapCm: caps.length > 1 ? caps : undefined,
      heightM,
      formFactor: ff,
      basalM2: caps.length === 1 ? calcBasalAreaM2(capToDap(caps[0])) : totalBasalM2,
      volM3: calcTreeVolumeM3(eqDapCm, heightM, ff),
      lat: pos.lat,
      lon: pos.lon,
      createdAt: Date.now(),
    });
    await saveProject(proj);
    await ctx.onProjectChanged(proj);
    showToast(`${sp.popular} registrada.`);
    renderVistoriaPage(host, ctx);
  };

  const photoLabel = el("input", { className: "input-glass", attrs: { style: "margin-bottom:8px", placeholder: "Rótulo (ex: Ipê-amarelo, APP)" } }) as HTMLInputElement;
  const gallery = el("div", { className: "photo-grid" });
  const camIn = el("input", { attrs: { type: "file", accept: "image/*", capture: "environment", hidden: "" } }) as HTMLInputElement;
  const libIn = el("input", { attrs: { type: "file", accept: "image/*", hidden: "" } }) as HTMLInputElement;

  const renderGallery = async () => {
    const media = await listProjectMedia(proj.id);
    gallery.replaceChildren(
      ...media.map((m) => {
        const img = el("img", { className: "photo-thumb", attrs: { title: "Toque para compartilhar/baixar" } }) as HTMLImageElement;
        const url = URL.createObjectURL(m.thumbBlob);
        img.src = url;
        img.onload = () => URL.revokeObjectURL(url);
        img.onclick = () => shareOrDownload(m.name, m.blob, "image/jpeg");
        return img;
      })
    );
  };
  renderGallery();

  const onPhoto = async (file?: File) => {
    if (!file) return;
    const asset = await processFieldPhoto(file, {
      projectId: proj.id,
      label: photoLabel.value.trim() || "VISTORIA",
      lat: coord?.lat ?? ctx.viewer.lastGps?.lat,
      lon: coord?.lon ?? ctx.viewer.lastGps?.lon,
      accuracy: ctx.viewer.lastGps?.accuracy,
    });
    await saveMediaAsset(asset);
    proj.photoIds.push(asset.id);
    await saveProject(proj);
    renderGallery();
  };

  const btnCam = el("button", { className: "btn btn-primary", text: "Abrir Câmera", attrs: { type: "button" } });
  const btnLib = el("button", { className: "btn", text: "Fototeca", attrs: { type: "button" } });
  btnCam.onclick = () => camIn.click();
  btnLib.onclick = () => libIn.click();
  camIn.onchange = () => onPhoto(camIn.files?.[0]);
  libIn.onchange = () => onPhoto(libIn.files?.[0]);

  const chkBox = el("div", { className: "item-list", attrs: { style: "margin-bottom:10px" } });
  proj.checklist.forEach((item) => {
    const sel = el("select", { className: "select-glass", attrs: { style: "width:125px" } },
      (["CONFORME", "MODERADO", "CRÍTICO"] as ChecklistStatus[]).map((opt) =>
        el("option", { text: opt, attrs: { value: opt, ...(item.status === opt ? { selected: "" } : {}) } })
      )
    ) as HTMLSelectElement;
    sel.onchange = async () => { item.status = sel.value as ChecklistStatus; await saveProject(proj); };
    chkBox.append(el("div", { className: "item-row" }, [el("span", { text: item.title, attrs: { style: "flex:1" } }), sel]));
  });

  const sigCanvas = el("canvas", { className: "sig-canvas" }) as HTMLCanvasElement;
  const sigPad = initSignaturePad(sigCanvas);
  const btnSigClear = el("button", { className: "btn", text: "Limpar", attrs: { type: "button" } });
  const btnSigSave = el("button", { className: "btn btn-topo", text: "Salvar Assinatura", attrs: { type: "button" } });
  btnSigClear.onclick = () => sigPad.clear();
  btnSigSave.onclick = async () => {
    proj.signatureDataUrl = sigPad.toDataUrl();
    await saveProject(proj);
    showToast("Assinatura salva no projeto.");
  };

  const content = el("div", { className: "page-content" }, [
    el("div", { className: "card" }, [
      coordPill,
      el("div", { className: "field-row", attrs: { style: "margin-bottom:8px" } }, [btnTap, btnGps, btnNewSp]),
      spSel, alertPill,
      el("div", { className: "form-grid", attrs: { style: "margin-bottom:8px" } }, [capIn, altIn]),
      el("div", { className: "field-row", attrs: { style: "margin-bottom:6px" } }, [el("small", { text: "Fator Forma:" }), ffIn]),
      calcOut, btnAddTree,
    ]),
    el("div", { className: "card" }, [
      el("div", { text: "Foto com Carimbo Georreferenciado", attrs: { style: "font-size:12px;font-weight:600;margin-bottom:8px" } }),
      photoLabel,
      el("div", { className: "field-row", attrs: { style: "margin-bottom:8px" } }, [btnCam, btnLib, camIn, libIn]),
      gallery,
    ]),
    el("div", { className: "card" }, [
      el("div", { text: "Checklist Ambiental & Assinatura", attrs: { style: "font-size:12px;font-weight:600;margin-bottom:8px" } }),
      chkBox, sigCanvas,
      el("div", { className: "field-row", attrs: { style: "margin-top:8px" } }, [btnSigClear, btnSigSave]),
    ]),
  ]);

  sheet.append(header, content);
  host.replaceChildren(sheet);
}
