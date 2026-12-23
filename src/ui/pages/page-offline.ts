import { clearAllOffline, deleteArea, getStorageStats, listAreas } from "../../storage/offline-store.ts";
import type { AppContext } from "../context.ts";
import { showAlert, showConfirm, showToast } from "../dialogs.ts";
import { el } from "../dom.ts";

export async function renderOfflinePage(host: HTMLElement, ctx: AppContext): Promise<void> {
  const proj = ctx.getProject();
  const info = ctx.boxCtrl.lastInfo;
  const areas = await listAreas(proj.id);
  const stats = await getStorageStats(proj.id);
  const mb = (stats.totalBytes / (1024 * 1024)).toFixed(2);

  const sheet = el("div", { className: "page-sheet" });
  const closeBtn = el("button", { className: "btn", text: "Mapa", attrs: { type: "button" } });
  closeBtn.onclick = () => ctx.closePage();

  const header = el("div", { className: "page-header" }, [
    el("div", {}, [
      el("h3", { text: "Mapa Offline (~1 m/px)", attrs: { tabindex: "-1" } }),
      el("small", { text: proj.farm, attrs: { style: "opacity:.75" } }),
    ]),
    closeBtn,
  ]);

  const offName = el("input", { className: "input-glass", attrs: { style: "margin-bottom:8px", placeholder: "Nome do trecho", value: proj.farm } }) as HTMLInputElement;
  const btnTwoTap = el("button", { className: "btn btn-primary", text: "2 Toques (SW → NE)", attrs: { type: "button" } });
  const btnQuickSq = el("button", { className: "btn btn-topo", text: "Quadrado 1 km²", attrs: { type: "button" } });
  const btnKmlBuf = el("button", { className: "btn", text: "Buffer KML (+150m)", attrs: { type: "button", ...(proj.kmlFeatures?.length ? {} : { disabled: "" }) } });

  btnTwoTap.onclick = () => ctx.startOfflineTwoTap();
  btnQuickSq.onclick = () => { ctx.boxCtrl.setQuickSquare(1000); renderOfflinePage(host, ctx); };
  btnKmlBuf.onclick = () => {
    try {
      ctx.boxCtrl.setBufferFromFeatures(proj.kmlFeatures, 150);
      renderOfflinePage(host, ctx);
    } catch (err) {
      showAlert("Offline", (err as Error).message);
    }
  };

  const estEl = el("div", {
    className: "mono",
    text: info ? `Zooms ${info.zooms.join("/")} (~1 m/px) • ${info.count}/${info.max} tiles` : "Selecione um retângulo acima.",
    attrs: { style: "font-size:11px;margin-bottom:6px;opacity:.88" },
  });
  const fillEl = el("div", { className: "progress-fill" });
  const btnStart = el("button", { className: "btn btn-primary", text: "Baixar Offline", attrs: { type: "button", ...(!info || info.count > info.max ? { disabled: "" } : {}) } });
  const btnCancel = el("button", { className: "btn", text: "Cancelar", attrs: { type: "button", disabled: "" } });

  btnStart.onclick = async () => {
    btnStart.disabled = true;
    btnCancel.disabled = false;
    try {
      const area = await ctx.boxCtrl.downloadSelected({
        provider: ctx.getBasemap(),
        projectId: proj.id,
        name: offName.value.trim() || proj.farm,
        onProgress: ({ done, total, skipped }) => {
          const pct = Math.round((done / total) * 100);
          fillEl.style.width = `${pct}%`;
          estEl.textContent = `Baixando ${done}/${total} (${pct}%) • ${skipped} em cache`;
        },
      });
      showToast(`Trecho "${area.name}" salvo offline.`);
      renderOfflinePage(host, ctx);
    } catch (err) {
      if ((err as Error).name !== "AbortError") await showAlert("Erro no Download", (err as Error).message);
    } finally {
      btnStart.disabled = false;
      btnCancel.disabled = true;
    }
  };
  btnCancel.onclick = () => ctx.boxCtrl.cancelDownload();

  const btnClear = el("button", { className: "btn btn-danger", text: "Limpar Tudo", attrs: { type: "button" } });
  btnClear.onclick = async () => {
    if (!(await showConfirm("Limpar Cache Offline", "Remover todos os mapas offline baixados?", "Limpar"))) return;
    await clearAllOffline();
    renderOfflinePage(host, ctx);
  };

  const listEl = el("div", { className: "item-list" });
  areas.forEach((a) => {
    const infoEl = el("div", { attrs: { style: "flex:1;cursor:pointer" } }, [
      el("div", {}, [el("b", { text: a.name })]),
      el("div", { className: "mono", text: `${a.provider.toUpperCase()} • z${a.zooms.join(",")} • ${a.tileCount} tiles`, attrs: { style: "font-size:10px;opacity:.75" } }),
    ]);
    infoEl.onclick = () => {
      ctx.closePage();
      ctx.viewer.map.fitBounds([[a.bounds.south, a.bounds.west], [a.bounds.north, a.bounds.east]]);
    };
    const delBtn = el("button", { className: "btn btn-danger", text: "Excluir", attrs: { type: "button" } });
    delBtn.onclick = async () => { await deleteArea(a.id); renderOfflinePage(host, ctx); };
    listEl.append(el("div", { className: "item-row" }, [infoEl, delBtn]));
  });

  const content = el("div", { className: "page-content" }, [
    el("div", { className: "card" }, [
      el("div", { text: "Seleção de Área Offline", attrs: { style: "font-size:12px;font-weight:600;margin-bottom:8px" } }),
      offName,
      el("div", { className: "field-row", attrs: { style: "margin-bottom:8px" } }, [btnTwoTap, btnQuickSq, btnKmlBuf]),
      estEl,
      el("div", { className: "progress-track", attrs: { style: "margin-bottom:8px" } }, [fillEl]),
      el("div", { className: "field-row" }, [btnStart, btnCancel]),
    ]),
    el("div", { className: "card" }, [
      el("div", { className: "field-row", attrs: { style: "justify-content:space-between;margin-bottom:8px" } }, [
        el("span", { className: "mono", text: `${stats.areaCount} área(s) • ${stats.totalTiles} tiles • ${mb} MB`, attrs: { style: "font-size:11px" } }),
        btnClear,
      ]),
      listEl,
    ]),
  ]);

  sheet.append(header, content);
  host.replaceChildren(sheet);
}
