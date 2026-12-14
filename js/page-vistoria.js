import { processFieldPhoto } from "./camera-stamp.js";
import { SPECIES_CATALOG, calcBasalAreaM2, calcTreeVolumeM3, capToDap } from "./environmental-tools.js";
import { triggerDownload } from "./export-bundle.js";
import { initSignaturePad } from "./field-nav.js";
import { saveProject } from "./project-store.js";
import { projectPoint } from "./utm-zone-manager.js";

export function renderVistoriaPage(host, ctx) {
  const proj = ctx.getProject();
  let coord = ctx.consumePendingCoord() || ctx.viewer.lastGps || null;

  host.innerHTML = `
    <div class="page-sheet">
      <div class="page-header">
        <div><h3>Vistoria &amp; Árvores (IEF-MG)</h3><small style="opacity:.7">${proj.farm}</small></div>
        <button id="pgClose" class="btn" type="button">Mapa</button>
      </div>
      <div class="page-content">
        <div class="card">
          <div id="vtCoordPill" class="pill mono" style="margin-bottom:8px"></div>
          <div class="field-row" style="margin-bottom:8px">
            <button id="btnVtTap" class="btn btn-topo" type="button">Toque no Mapa</button>
            <button id="btnVtGps" class="btn" type="button">Usar GPS Atual</button>
          </div>
          <select id="vtSpecies" class="select-glass" style="margin-bottom:6px">${SPECIES_CATALOG.map((s, i) => `<option value="${i}">${s.popular} (${s.scientific})${s.protectedMg ? " ★" : ""}</option>`).join("")}</select>
          <div id="vtAlert" class="pill pill-warn hidden" style="margin-bottom:8px"></div>
          <div class="form-grid" style="margin-bottom:8px">
            <input id="vtCap" type="number" step="0.1" class="input-glass" placeholder="CAP (cm)" />
            <input id="vtAlt" type="number" step="0.1" class="input-glass" placeholder="Altura (m)" />
          </div>
          <div id="vtCalc" class="mono" style="font-size:11px;margin-bottom:8px;opacity:.85">DAP: -- | Área Basal: -- | Vol: --</div>
          <button id="btnVtAddTree" class="btn btn-primary" style="width:100%" type="button">Registrar Árvore (${proj.trees.length})</button>
        </div>
        <div class="card">
          <div style="font-size:12px;font-weight:600;margin-bottom:8px">Foto com Carimbo Georreferenciado</div>
          <input id="vtPhotoLabel" class="input-glass" style="margin-bottom:8px" placeholder="Rótulo (ex: Ipê-amarelo, APP)" />
          <div class="field-row" style="margin-bottom:8px">
            <button id="btnVtCam" class="btn btn-primary" type="button">Abrir Câmera</button>
            <button id="btnVtLib" class="btn" type="button">Puxar da Fototeca</button>
            <input id="vtCamInput" type="file" accept="image/*" capture="environment" hidden />
            <input id="vtLibInput" type="file" accept="image/*" hidden />
          </div>
          <div id="vtGallery" class="photo-grid"></div>
        </div>
        <div class="card">
          <div style="font-size:12px;font-weight:600;margin-bottom:8px">Checklist Ambiental &amp; Assinatura</div>
          <div id="vtCheck" class="item-list" style="margin-bottom:10px"></div>
          <canvas id="vtSig" class="sig-canvas"></canvas>
          <div class="field-row" style="margin-top:8px">
            <button id="btnSigClear" class="btn" type="button">Limpar</button>
            <button id="btnSigSave" class="btn btn-topo" type="button">Salvar Assinatura</button>
          </div>
        </div>
      </div>
    </div>`;

  const syncCoord = () => {
    const pill = host.querySelector("#vtCoordPill");
    if (!coord) { pill.textContent = "Sem coordenada — toque no mapa ou use GPS"; return; }
    const u = projectPoint(coord.lat, coord.lon);
    pill.textContent = `Coord: E ${u.easting.toFixed(2)} N ${u.northing.toFixed(2)} (${u.epsg})`;
  };
  syncCoord();

  const spSel = host.querySelector("#vtSpecies");
  const syncSp = () => {
    const sp = SPECIES_CATALOG[Number(spSel.value)];
    const al = host.querySelector("#vtAlert");
    al.classList.toggle("hidden", !sp?.protectedMg);
    al.textContent = sp?.protectedMg ? `⚠ ${sp.note}` : "";
  };
  spSel.onchange = syncSp;
  syncSp();

  const updateCalc = () => {
    const cap = Number(host.querySelector("#vtCap").value);
    const alt = Number(host.querySelector("#vtAlt").value);
    const dap = capToDap(cap);
    host.querySelector("#vtCalc").textContent = `DAP: ${dap.toFixed(1)} cm | Basal: ${calcBasalAreaM2(dap).toFixed(4)} m² | Vol: ${calcTreeVolumeM3(dap, alt).toFixed(4)} m³`;
  };
  host.querySelector("#vtCap").oninput = updateCalc;
  host.querySelector("#vtAlt").oninput = updateCalc;

  host.querySelector("#pgClose").onclick = () => ctx.closePage();
  host.querySelector("#btnVtTap").onclick = () => ctx.requestMapPick("vistoria", "Toque no mapa para capturar coordenada da árvore");
  host.querySelector("#btnVtGps").onclick = () => {
    if (!ctx.viewer.lastGps) return alert("Ative o GPS na página GPS primeiro.");
    coord = { lat: ctx.viewer.lastGps.lat, lon: ctx.viewer.lastGps.lon };
    syncCoord();
  };

  host.querySelector("#btnVtAddTree").onclick = async () => {
    const capCm = Number(host.querySelector("#vtCap").value);
    const heightM = Number(host.querySelector("#vtAlt").value);
    if (!capCm || !heightM) return alert("Informe CAP (cm) e Altura (m).");
    const pos = coord || { lat: ctx.viewer.map.getCenter().lat, lon: ctx.viewer.map.getCenter().lng };
    const sp = SPECIES_CATALOG[Number(spSel.value)];
    const dapCm = capToDap(capCm);
    proj.trees.push({ ...sp, capCm, dapCm, heightM, basalM2: calcBasalAreaM2(dapCm), volM3: calcTreeVolumeM3(dapCm, heightM), lat: pos.lat, lon: pos.lon });
    await saveProject(proj);
    ctx.viewer.renderTrees(proj.trees);
    renderVistoriaPage(host, ctx);
  };

  const renderGallery = () => {
    const gal = host.querySelector("#vtGallery");
    gal.innerHTML = "";
    (proj.photos || []).forEach((ph) => {
      const img = document.createElement("img");
      img.src = ph.dataUrl;
      img.className = "photo-thumb";
      img.title = "Toque para baixar";
      img.onclick = () => triggerDownload(ph.name, ph.dataUrl);
      gal.prepend(img);
    });
  };
  renderGallery();

  const onPhoto = async (file) => {
    if (!file) return;
    const res = await processFieldPhoto(file, {
      label: host.querySelector("#vtPhotoLabel").value.trim() || "VISTORIA",
      lat: coord?.lat ?? ctx.viewer.lastGps?.lat,
      lon: coord?.lon ?? ctx.viewer.lastGps?.lon,
      accuracy: ctx.viewer.lastGps?.accuracy,
    });
    proj.photos.push(res);
    await saveProject(proj);
    renderGallery();
  };
  host.querySelector("#btnVtCam").onclick = () => host.querySelector("#vtCamInput").click();
  host.querySelector("#btnVtLib").onclick = () => host.querySelector("#vtLibInput").click();
  host.querySelector("#vtCamInput").onchange = (e) => onPhoto(e.target.files?.[0]);
  host.querySelector("#vtLibInput").onchange = (e) => onPhoto(e.target.files?.[0]);

  const chkBox = host.querySelector("#vtCheck");
  proj.checklist.forEach((item) => {
    const row = document.createElement("div");
    row.className = "item-row";
    row.innerHTML = `<span style="flex:1">${item.title}</span>`;
    const sel = document.createElement("select");
    sel.className = "select-glass";
    sel.style.width = "120px";
    ["CONFORME", "MODERADO", "CRÍTICO"].forEach((opt) => sel.add(new Option(opt, opt, false, item.status === opt)));
    sel.onchange = async () => { item.status = sel.value; await saveProject(proj); };
    row.appendChild(sel);
    chkBox.appendChild(row);
  });

  const sigPad = initSignaturePad(host.querySelector("#vtSig"));
  host.querySelector("#btnSigClear").onclick = () => sigPad.clear();
  host.querySelector("#btnSigSave").onclick = async () => {
    proj.signatureDataUrl = sigPad.toDataUrl();
    await saveProject(proj);
    alert("Assinatura salva no projeto.");
  };
}
