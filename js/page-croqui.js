import { processFieldPhoto } from "./camera-stamp.js";
import { saveProject } from "./project-store.js";
import { projectPoint } from "./utm-zone-manager.js";

const POINT_TYPES = ["Marco (M)", "Ponto (P)", "Virtual (V)", "Cerca", "Nascente", "Benfeitoria"];
const BOUNDARY_TYPES = ["Cerca", "Córrego", "Estrada", "Valo", "Muro", "Divisa Seca"];

export function renderCroquiPage(host, ctx) {
  const proj = ctx.getProject();
  let coord = ctx.consumePendingCoord() || ctx.viewer.lastGps || null;
  const draftPhotos = [];
  const nextSeq = (proj.croquiPoints?.length || 0) + 1;

  host.innerHTML = `
    <div class="page-sheet">
      <div class="page-header">
        <div><h3>Croqui Técnico &amp; Divisas</h3><small style="opacity:.7">${proj.farm}</small></div>
        <button id="pgClose" class="btn" type="button">Mapa</button>
      </div>
      <div class="page-content">
        <div class="card">
          <div id="cqCoordPill" class="pill mono" style="margin-bottom:8px">${coord ? `Coord: ${coord.lat.toFixed(6)}, ${coord.lon.toFixed(6)}` : "Sem coordenada — escolha abaixo"}</div>
          <div class="field-row" style="margin-bottom:8px">
            <button id="btnCqTap" class="btn btn-topo" type="button">Toque no Mapa</button>
            <button id="btnCqGps" class="btn" type="button">Usar GPS Atual</button>
          </div>
          <div class="form-grid" style="margin-bottom:8px">
            <input id="cqCode" class="input-glass" placeholder="Código (ex: M-01)" value="P-${String(nextSeq).padStart(2, "0")}" />
            <select id="cqType" class="select-glass">${POINT_TYPES.map((t) => `<option>${t}</option>`).join("")}</select>
            <select id="cqDiv" class="select-glass">${BOUNDARY_TYPES.map((b) => `<option>${b}</option>`).join("")}</select>
            <input id="cqNeighbor" class="input-glass" placeholder="Confrontante (vizinho)" />
          </div>
          <input id="cqObs" class="input-glass" style="margin-bottom:8px" placeholder="Observações de campo" />
          <div class="field-row" style="margin-bottom:8px">
            <button id="btnCqCam" class="btn" type="button">Abrir Câmera</button>
            <button id="btnCqLib" class="btn" type="button">Fototeca</button>
            <span id="cqPhotoCount" class="mono" style="font-size:11px">0 foto(s)</span>
            <input id="cqCamInput" type="file" accept="image/*" capture="environment" hidden />
            <input id="cqLibInput" type="file" accept="image/*" hidden />
          </div>
          <div id="cqGallery" class="photo-grid" style="margin-bottom:8px"></div>
          <button id="btnCqSave" class="btn btn-primary" style="width:100%" type="button">Salvar Ponto no Croqui</button>
        </div>
        <div class="card">
          <div style="font-size:12px;font-weight:600;margin-bottom:8px">Pontos Lançados (${proj.croquiPoints.length})</div>
          <div id="cqList" class="item-list"></div>
        </div>
      </div>
    </div>`;

  const updateCoordLabel = () => {
    const pill = host.querySelector("#cqCoordPill");
    if (!coord) { pill.textContent = "Sem coordenada — escolha abaixo"; return; }
    const u = projectPoint(coord.lat, coord.lon);
    pill.textContent = `E ${u.easting.toFixed(2)} | N ${u.northing.toFixed(2)} (${u.epsg})`;
  };
  updateCoordLabel();

  host.querySelector("#pgClose").onclick = () => ctx.closePage();
  host.querySelector("#btnCqTap").onclick = () => ctx.requestMapPick("croqui", "Toque no mapa para marcar o ponto do Croqui");
  host.querySelector("#btnCqGps").onclick = () => {
    if (!ctx.viewer.lastGps) return alert("Ative o GPS na página GPS primeiro.");
    coord = { lat: ctx.viewer.lastGps.lat, lon: ctx.viewer.lastGps.lon };
    updateCoordLabel();
  };

  const handlePhoto = async (file) => {
    if (!file) return;
    const res = await processFieldPhoto(file, {
      label: host.querySelector("#cqCode").value.trim() || "CROQUI",
      lat: coord?.lat,
      lon: coord?.lon,
      accuracy: ctx.viewer.lastGps?.accuracy,
    });
    draftPhotos.push(res);
    host.querySelector("#cqPhotoCount").textContent = `${draftPhotos.length} foto(s)`;
    const img = document.createElement("img");
    img.src = res.dataUrl;
    img.className = "photo-thumb";
    host.querySelector("#cqGallery").prepend(img);
  };

  host.querySelector("#btnCqCam").onclick = () => host.querySelector("#cqCamInput").click();
  host.querySelector("#btnCqLib").onclick = () => host.querySelector("#cqLibInput").click();
  host.querySelector("#cqCamInput").onchange = (e) => handlePhoto(e.target.files?.[0]);
  host.querySelector("#cqLibInput").onchange = (e) => handlePhoto(e.target.files?.[0]);

  host.querySelector("#btnCqSave").onclick = async () => {
    if (!coord) return alert("Capture uma coordenada pelo Mapa ou GPS primeiro.");
    proj.croquiPoints.push({
      id: `cq-${Date.now()}`,
      code: host.querySelector("#cqCode").value.trim() || `P-${nextSeq}`,
      pointType: host.querySelector("#cqType").value,
      boundaryType: host.querySelector("#cqDiv").value,
      neighbor: host.querySelector("#cqNeighbor").value.trim(),
      obs: host.querySelector("#cqObs").value.trim(),
      lat: coord.lat,
      lon: coord.lon,
      photos: draftPhotos,
    });
    await saveProject(proj);
    ctx.viewer.renderCroqui(proj.croquiPoints);
    renderCroquiPage(host, ctx);
  };

  const list = host.querySelector("#cqList");
  proj.croquiPoints.forEach((p, idx) => {
    const row = document.createElement("div");
    row.className = "item-row";
    row.innerHTML = `<div style="min-width:0;flex:1;cursor:pointer"><b>${p.code}</b> • ${p.pointType}<div style="font-size:11px;opacity:.75">Divisa: ${p.boundaryType} | Confr.: ${p.neighbor || "—"}</div></div>`;
    row.firstChild.onclick = () => { ctx.closePage(); ctx.viewer.flyTo(p.lat, p.lon, 18); };
    const del = document.createElement("button");
    del.className = "btn btn-danger";
    del.textContent = "X";
    del.onclick = async () => {
      proj.croquiPoints.splice(idx, 1);
      await saveProject(proj);
      ctx.viewer.renderCroqui(proj.croquiPoints);
      renderCroquiPage(host, ctx);
    };
    row.appendChild(del);
    list.appendChild(row);
  });
}
