import { shareOrDownload } from "../../geo/export-bundle.ts";
import { getStorageEstimate } from "../../storage/db.ts";
import {
  createProject,
  deleteProject,
  exportProjectJson,
  importProjectJson,
  listProjects,
  saveProject,
  setActiveProjectId,
} from "../../storage/project-store.ts";
import type { AppContext } from "../context.ts";
import { showAlert, showConfirm, showPrompt, showToast } from "../dialogs.ts";
import { el } from "../dom.ts";

export async function renderProjectsPage(host: HTMLElement, ctx: AppContext): Promise<void> {
  const proj = ctx.getProject();
  const [all, est] = await Promise.all([listProjects(), getStorageEstimate()]);

  const sheet = el("div", { className: "page-sheet" });
  const closeBtn = el("button", { className: "btn", text: "Mapa", attrs: { type: "button" } });
  closeBtn.onclick = () => ctx.closePage();

  const header = el("div", { className: "page-header" }, [
    el("div", {}, [
      el("h3", { text: "Projetos & Imóveis", attrs: { tabindex: "-1" } }),
      el("small", { className: "mono", text: `Disco: ${est.usageMb.toFixed(1)} MB usados`, attrs: { style: "opacity:.75" } }),
    ]),
    closeBtn,
  ]);

  const pFarm = el("input", { className: "input-glass", attrs: { placeholder: "Nome da Fazenda / Imóvel", value: proj.farm || "" } }) as HTMLInputElement;
  const pOwner = el("input", { className: "input-glass", attrs: { placeholder: "Proprietário", value: proj.owner || "" } }) as HTMLInputElement;
  const pMat = el("input", { className: "input-glass", attrs: { placeholder: "Matrícula", value: proj.matricula || "" } }) as HTMLInputElement;
  const pCity = el("input", { className: "input-glass", attrs: { placeholder: "Município / UF", value: proj.city || "" } }) as HTMLInputElement;

  const btnSave = el("button", { className: "btn btn-primary", text: "Salvar Dados", attrs: { type: "button" } });
  const btnNew = el("button", { className: "btn btn-topo", text: "+ Novo Projeto", attrs: { type: "button" } });
  const btnBackup = el("button", { className: "btn", text: "Backup JSON", attrs: { type: "button" } });
  const btnRestore = el("button", { className: "btn", text: "Importar JSON", attrs: { type: "button" } });
  const restoreInput = el("input", { attrs: { type: "file", accept: ".json", hidden: "" } }) as HTMLInputElement;

  btnSave.onclick = async () => {
    proj.farm = pFarm.value.trim() || "Sem Nome";
    proj.owner = pOwner.value.trim();
    proj.matricula = pMat.value.trim();
    proj.city = pCity.value.trim();
    await saveProject(proj);
    await ctx.onProjectChanged(proj);
    showToast("Dados do imóvel salvos.");
    renderProjectsPage(host, ctx);
  };

  btnNew.onclick = async () => {
    const farm = await showPrompt("Novo Projeto", "Informe o nome da Fazenda / Imóvel:", "Fazenda Nova");
    if (!farm) return;
    const created = await createProject({ farm });
    await ctx.onProjectChanged(created, true);
    renderProjectsPage(host, ctx);
  };

  btnBackup.onclick = () =>
    shareOrDownload(`${proj.farm.replace(/\s+/g, "_")}_backup.json`, exportProjectJson(proj), "application/json");

  btnRestore.onclick = () => restoreInput.click();
  restoreInput.onchange = async () => {
    const file = restoreInput.files?.[0];
    if (!file) return;
    try {
      const imported = await importProjectJson(await file.text());
      await ctx.onProjectChanged(imported, true);
      showToast("Projeto importado.");
      renderProjectsPage(host, ctx);
    } catch (err) {
      await showAlert("Erro ao importar", (err as Error).message);
    }
  };

  const listEl = el("div", { className: "item-list" });
  for (const item of all) {
    const isCurrent = item.id === proj.id;
    const info = el("div", { attrs: { style: "min-width:0;flex:1" } }, [
      el("div", {}, [
        el("b", { text: item.farm }),
        ...(isCurrent ? [el("span", { className: "pill pill-online", text: "ATIVO", attrs: { style: "margin-left:6px" } })] : []),
      ]),
      el("div", { className: "mono", text: `${item.owner || "Sem proprietário"} • Mat. ${item.matricula || "—"}`, attrs: { style: "font-size:10px;opacity:.75" } }),
    ]);
    const actions = el("div", { className: "field-row" });
    if (!isCurrent) {
      const openBtn = el("button", { className: "btn btn-topo", text: "Abrir", attrs: { type: "button" } });
      openBtn.onclick = async () => {
        setActiveProjectId(item.id);
        await ctx.onProjectChanged(item, true);
        ctx.closePage();
      };
      actions.append(openBtn);
      if (all.length > 1) {
        const delBtn = el("button", { className: "btn btn-danger", text: "Excluir", attrs: { type: "button" } });
        delBtn.onclick = async () => {
          if (!(await showConfirm("Excluir Projeto", `Excluir "${item.farm}" e suas fotos/trilhas?`, "Excluir"))) return;
          await deleteProject(item.id);
          renderProjectsPage(host, ctx);
        };
        actions.append(delBtn);
      }
    }
    listEl.append(el("div", { className: "item-row" }, [info, actions]));
  }

  const content = el("div", { className: "page-content" }, [
    el("div", { className: "card" }, [
      el("div", { text: "Projeto Ativo", attrs: { style: "font-size:12px;font-weight:600;margin-bottom:8px" } }),
      el("div", { className: "form-grid", attrs: { style: "margin-bottom:8px" } }, [pFarm, pOwner, pMat, pCity]),
      el("div", { className: "field-row" }, [btnSave, btnNew, btnBackup, btnRestore, restoreInput]),
    ]),
    el("div", { className: "card" }, [
      el("div", { text: `Projetos Salvos (${all.length})`, attrs: { style: "font-size:12px;font-weight:600;margin-bottom:8px" } }),
      listEl,
    ]),
  ]);

  sheet.append(header, content);
  host.replaceChildren(sheet);
}
