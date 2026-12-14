import { clearAllOffline, deleteArea, getStorageStats, listAreas } from "./offline-store.js";

export async function renderOfflinePage(host, ctx) {
  const proj = ctx.getProject();
  const info = ctx.boxCtrl.lastInfo;
  const areas = await listAreas(proj.id);
  const stats = await getStorageStats(proj.id);
  const mb = (stats.totalBytes / (1024 * 1024)).toFixed(2);

  host.innerHTML = `
    <div class="page-sheet">
      <div class="page-header">
        <div><h3>Mapa Offline (~1 m/px)</h3><small style="opacity:.7">${proj.farm}</small></div>
        <button id="pgClose" class="btn" type="button">Mapa</button>
      </div>
      <div class="page-content">
        <div class="card">
          <div style="font-size:12px;font-weight:600;margin-bottom:8px">Seleção Fácil no Mapa (2 Toques)</div>
          <input id="offName" class="input-glass" style="margin-bottom:8px" placeholder="Nome do trecho (ex: Sede / Divisa Norte)" value="${proj.farm}" />
          <div class="field-row" style="margin-bottom:8px">
            <button id="btnTwoTap" class="btn btn-primary" type="button">Selecionar 2 Toques (SW → NE)</button>
            <button id="btnQuickSq" class="btn btn-topo" type="button">Quadrado 1 km²</button>
          </div>
          <div id="offEstimate" class="mono" style="font-size:11px;margin-bottom:6px;opacity:.88">${info ? `Zooms ${info.zooms.join("/")} (~1 m/px) • ${info.count}/${info.max} tiles` : "Toque no botão acima para marcar os 2 cantos no mapa."}</div>
          <div class="progress-track" style="margin-bottom:8px"><div id="offFill" class="progress-fill"></div></div>
          <div class="field-row">
            <button id="btnOffStart" class="btn btn-primary" type="button" ${!info || info.count > info.max ? "disabled" : ""}>Baixar Offline</button>
            <button id="btnOffCancel" class="btn" type="button" disabled>Cancelar</button>
          </div>
        </div>
        <div class="card">
          <div class="field-row" style="justify-content:space-between;margin-bottom:8px">
            <span class="mono" style="font-size:11px">${stats.areaCount} área(s) • ${stats.totalTiles} tiles • ${mb} MB</span>
            <button id="btnOffClear" class="btn btn-danger" type="button">Limpar Tudo</button>
          </div>
          <div id="offList" class="item-list"></div>
        </div>
      </div>
    </div>`;

  host.querySelector("#pgClose").onclick = () => ctx.closePage();
  host.querySelector("#btnTwoTap").onclick = () => ctx.startOfflineTwoTap();
  host.querySelector("#btnQuickSq").onclick = () => {
    ctx.boxCtrl.setQuickSquare(1000);
    renderOfflinePage(host, ctx);
  };

  host.querySelector("#btnOffStart").onclick = async () => {
    const startBtn = host.querySelector("#btnOffStart");
    const cancelBtn = host.querySelector("#btnOffCancel");
    startBtn.disabled = true;
    cancelBtn.disabled = false;
    try {
      await ctx.boxCtrl.downloadSelected({
        provider: ctx.getBasemap(),
        projectId: proj.id,
        name: host.querySelector("#offName").value.trim() || proj.farm,
        onProgress: ({ done, total }) => {
          const pct = Math.round((done / total) * 100);
          host.querySelector("#offFill").style.width = `${pct}%`;
          host.querySelector("#offEstimate").textContent = `Baixando ${done}/${total} tiles (${pct}%)`;
        },
      });
      renderOfflinePage(host, ctx);
    } catch (err) {
      if (err.name !== "AbortError") alert(err.message);
    } finally {
      startBtn.disabled = false;
      cancelBtn.disabled = true;
    }
  };
  host.querySelector("#btnOffCancel").onclick = () => ctx.boxCtrl.cancelDownload();
  host.querySelector("#btnOffClear").onclick = async () => {
    await clearAllOffline();
    renderOfflinePage(host, ctx);
  };

  const list = host.querySelector("#offList");
  areas.forEach((a) => {
    const row = document.createElement("div");
    row.className = "item-row";
    row.innerHTML = `<div style="flex:1;cursor:pointer"><b>${a.name}</b><div class="mono" style="font-size:10px;opacity:.75">${a.provider.toUpperCase()} • z${a.zooms.join(",")} • ${a.tileCount} tiles</div></div>`;
    row.firstChild.onclick = () => {
      ctx.closePage();
      ctx.viewer.map.fitBounds([[a.bounds.south, a.bounds.west], [a.bounds.north, a.bounds.east]]);
    };
    const del = document.createElement("button");
    del.className = "btn btn-danger";
    del.textContent = "Excluir";
    del.onclick = async () => {
      await deleteArea(a.id);
      renderOfflinePage(host, ctx);
    };
    row.appendChild(del);
    list.appendChild(row);
  });
}
