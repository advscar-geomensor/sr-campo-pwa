import { processFieldPhoto } from "../../field/camera-stamp.ts";
import { computeWeightedGnssAverage, type GnssSample } from "../../field/gnss-averager.ts";
import { projectPoint } from "../../geo/utm-zone-manager.ts";
import { getMediaAsset, saveMediaAsset } from "../../storage/media-store.ts";
import { saveProject } from "../../storage/project-store.ts";
import type { NtgirClass } from "../../types/domain.ts";
import type { AppContext } from "../context.ts";
import { showAlert, showConfirm, showToast } from "../dialogs.ts";
import { el } from "../dom.ts";

const POINT_TYPES = ["Marco (M)", "Ponto (P)", "Virtual (V)", "Cerca", "Nascente", "Benfeitoria"];
const BOUNDARY_TYPES = ["Cerca", "Córrego", "Estrada", "Valo", "Muro", "Divisa Seca"];

export function renderCroquiPage(host: HTMLElement, ctx: AppContext): void {
  const proj = ctx.getProject();
  const editing = ctx.getEditingCroqui();
  let coord = ctx.consumePendingCoord() || (editing ? { lat: editing.lat, lon: editing.lon } : ctx.viewer.lastGps || null);
  let avgMeta: { accuracyM?: number; avgSamples?: number; ntgir?: NtgirClass } = editing
    ? { accuracyM: editing.accuracyM, avgSamples: editing.avgSamples, ntgir: editing.ntgir }
    : {};
  const draftPhotoIds: string[] = editing ? [...(editing.photoIds || [])] : [];
  const nextSeq = (proj.croquiPoints?.length || 0) + 1;

  const sheet = el("div", { className: "page-sheet" });
  const closeBtn = el("button", { className: "btn", text: "Mapa", attrs: { type: "button" } });
  closeBtn.onclick = () => { ctx.setEditingCroqui(null); ctx.closePage(); };

  const header = el("div", { className: "page-header" }, [
    el("div", {}, [
      el("h3", { text: editing ? `Editar ${editing.code}` : "Croqui Técnico & Divisas", attrs: { tabindex: "-1" } }),
      el("small", { text: proj.farm, attrs: { style: "opacity:.75" } }),
    ]),
    closeBtn,
  ]);

  const coordPill = el("div", { className: "pill mono", attrs: { style: "margin-bottom:8px" } });
  const syncCoord = () => {
    if (!coord) { coordPill.textContent = "Sem coordenada — escolha abaixo"; return; }
    const u = projectPoint(coord.lat, coord.lon);
    const ntgirStr = avgMeta.ntgir ? ` • NTGIR ${avgMeta.ntgir} (±${avgMeta.accuracyM?.toFixed(1)}m)` : "";
    coordPill.textContent = `E ${u.easting.toFixed(2)} | N ${u.northing.toFixed(2)} (${u.epsg})${ntgirStr}`;
  };
  syncCoord();

  const btnTap = el("button", { className: "btn btn-topo", text: "Toque no Mapa", attrs: { type: "button" } });
  const btnGps = el("button", { className: "btn", text: "GPS Atual", attrs: { type: "button" } });
  const btnAvg = el("button", { className: "btn btn-primary", text: "Média GNSS (8s)", attrs: { type: "button" } });

  btnTap.onclick = () => ctx.requestMapPick("croqui", "Toque no mapa para marcar o ponto do Croqui");
  btnGps.onclick = async () => {
    if (!ctx.viewer.lastGps) return showAlert("GPS", "Ative o GPS na página GPS primeiro.");
    coord = { lat: ctx.viewer.lastGps.lat, lon: ctx.viewer.lastGps.lon };
    avgMeta = { accuracyM: ctx.viewer.lastGps.accuracy };
    syncCoord();
  };

  let avgTimer: number | null = null;
  btnAvg.onclick = () => {
    if (avgTimer) return;
    if (!navigator.geolocation) return showAlert("GPS", "Geolocalização indisponível.");
    const samples: GnssSample[] = [];
    btnAvg.disabled = true;
    const watch = navigator.geolocation.watchPosition(
      (pos) => {
        samples.push({ lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy, ts: Date.now() });
        btnAvg.textContent = `Coletando ${samples.length} pts...`;
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 }
    );
    avgTimer = window.setTimeout(async () => {
      navigator.geolocation.clearWatch(watch);
      avgTimer = null;
      btnAvg.disabled = false;
      btnAvg.textContent = "Média GNSS (8s)";
      if (samples.length === 0) return showAlert("Média GNSS", "Nenhuma leitura recebida em 8s.");
      const res = computeWeightedGnssAverage(samples);
      coord = { lat: res.lat, lon: res.lon };
      avgMeta = { accuracyM: res.weightedAccuracyM, avgSamples: res.samples, ntgir: res.ntgir };
      syncCoord();
      showToast(`Média concluída: ${res.samples} leituras (NTGIR ${res.ntgir})`);
    }, 8000);
  };

  const cqCode = el("input", { className: "input-glass", attrs: { placeholder: "Código (ex: M-01)", value: editing?.code || `P-${String(nextSeq).padStart(2, "0")}` } }) as HTMLInputElement;
  const cqType = el("select", { className: "select-glass" }, POINT_TYPES.map((t) => el("option", { text: t }))) as HTMLSelectElement;
  if (editing) cqType.value = editing.pointType;
  const cqDiv = el("select", { className: "select-glass" }, BOUNDARY_TYPES.map((b) => el("option", { text: b }))) as HTMLSelectElement;
  if (editing) cqDiv.value = editing.boundaryType;
  const cqNeighbor = el("input", { className: "input-glass", attrs: { placeholder: "Confrontante (vizinho)", value: editing?.neighbor || "" } }) as HTMLInputElement;
  const cqObs = el("input", { className: "input-glass", attrs: { style: "margin-bottom:8px", placeholder: "Observações de campo", value: editing?.obs || "" } }) as HTMLInputElement;

  const photoCount = el("span", { className: "mono", text: `${draftPhotoIds.length} foto(s)`, attrs: { style: "font-size:11px" } });
  const gallery = el("div", { className: "photo-grid", attrs: { style: "margin-bottom:8px" } });
  const camIn = el("input", { attrs: { type: "file", accept: "image/*", capture: "environment", hidden: "" } }) as HTMLInputElement;
  const libIn = el("input", { attrs: { type: "file", accept: "image/*", hidden: "" } }) as HTMLInputElement;

  const addThumb = (assetId: string, blob: Blob) => {
    const img = el("img", { className: "photo-thumb" }) as HTMLImageElement;
    const url = URL.createObjectURL(blob);
    img.src = url;
    img.onload = () => URL.revokeObjectURL(url);
    img.dataset.id = assetId;
    gallery.prepend(img);
  };
  draftPhotoIds.forEach((id) => getMediaAsset(id).then((m) => m && addThumb(m.id, m.thumbBlob)));

  const handlePhoto = async (file?: File) => {
    if (!file) return;
    const asset = await processFieldPhoto(file, {
      projectId: proj.id,
      label: cqCode.value.trim() || "CROQUI",
      lat: coord?.lat,
      lon: coord?.lon,
      accuracy: avgMeta.accuracyM ?? ctx.viewer.lastGps?.accuracy,
    });
    await saveMediaAsset(asset);
    draftPhotoIds.push(asset.id);
    photoCount.textContent = `${draftPhotoIds.length} foto(s)`;
    addThumb(asset.id, asset.thumbBlob);
  };

  const btnCam = el("button", { className: "btn", text: "Câmera", attrs: { type: "button" } });
  const btnLib = el("button", { className: "btn", text: "Fototeca", attrs: { type: "button" } });
  btnCam.onclick = () => camIn.click();
  btnLib.onclick = () => libIn.click();
  camIn.onchange = () => handlePhoto(camIn.files?.[0]);
  libIn.onchange = () => handlePhoto(libIn.files?.[0]);

  const btnSave = el("button", { className: "btn btn-primary", text: editing ? "Atualizar Ponto" : "Salvar Ponto no Croqui", attrs: { type: "button", style: "width:100%" } });
  btnSave.onclick = async () => {
    if (!coord) return showAlert("Coordenada", "Capture uma coordenada pelo Mapa ou GPS primeiro.");
    const payload = {
      id: editing?.id || `cq-${Date.now()}`,
      code: cqCode.value.trim() || `P-${nextSeq}`,
      pointType: cqType.value,
      boundaryType: cqDiv.value,
      neighbor: cqNeighbor.value.trim(),
      obs: cqObs.value.trim(),
      lat: coord.lat,
      lon: coord.lon,
      accuracyM: avgMeta.accuracyM,
      avgSamples: avgMeta.avgSamples,
      ntgir: avgMeta.ntgir,
      photoIds: draftPhotoIds,
      createdAt: editing?.createdAt || Date.now(),
    };
    if (editing) {
      const idx = proj.croquiPoints.findIndex((x) => x.id === editing.id);
      if (idx >= 0) proj.croquiPoints[idx] = payload;
      ctx.setEditingCroqui(null);
    } else {
      proj.croquiPoints.push(payload);
    }
    await saveProject(proj);
    await ctx.onProjectChanged(proj);
    showToast("Ponto salvo no croqui.");
    renderCroquiPage(host, ctx);
  };

  const listEl = el("div", { className: "item-list" });
  proj.croquiPoints.forEach((p, idx) => {
    const info = el("div", { attrs: { style: "min-width:0;flex:1;cursor:pointer" } }, [
      el("div", {}, [el("b", { text: `${p.code} • ${p.pointType}` })]),
      el("div", { text: `Divisa: ${p.boundaryType} | Confr.: ${p.neighbor || "—"}`, attrs: { style: "font-size:11px;opacity:.75" } }),
    ]);
    info.onclick = () => { ctx.closePage(); ctx.viewer.flyTo(p.lat, p.lon, 18); };

    const editBtn = el("button", { className: "btn", text: "✎", attrs: { type: "button", title: "Editar" } });
    editBtn.onclick = () => { ctx.setEditingCroqui(p); renderCroquiPage(host, ctx); };
    const goBtn = el("button", { className: "btn btn-topo", text: "⌖", attrs: { type: "button", title: "Locar" } });
    goBtn.onclick = () => { ctx.closePage(); ctx.startStakeout(p.code, p.lat, p.lon); };
    const delBtn = el("button", { className: "btn btn-danger", text: "X", attrs: { type: "button" } });
    delBtn.onclick = async () => {
      if (!(await showConfirm("Excluir Ponto", `Remover ${p.code} do croqui?`, "Excluir"))) return;
      proj.croquiPoints.splice(idx, 1);
      await saveProject(proj);
      await ctx.onProjectChanged(proj);
      renderCroquiPage(host, ctx);
    };
    listEl.append(el("div", { className: "item-row" }, [info, el("div", { className: "field-row" }, [editBtn, goBtn, delBtn])]));
  });

  const content = el("div", { className: "page-content" }, [
    el("div", { className: "card" }, [
      coordPill,
      el("div", { className: "field-row", attrs: { style: "margin-bottom:8px" } }, [btnTap, btnGps, btnAvg]),
      el("div", { className: "form-grid", attrs: { style: "margin-bottom:8px" } }, [cqCode, cqType, cqDiv, cqNeighbor]),
      cqObs,
      el("div", { className: "field-row", attrs: { style: "margin-bottom:8px" } }, [btnCam, btnLib, photoCount, camIn, libIn]),
      gallery,
      btnSave,
    ]),
    el("div", { className: "card" }, [
      el("div", { text: `Pontos Lançados (${proj.croquiPoints.length})`, attrs: { style: "font-size:12px;font-weight:600;margin-bottom:8px" } }),
      listEl,
    ]),
  ]);

  sheet.append(header, content);
  host.replaceChildren(sheet);
}
