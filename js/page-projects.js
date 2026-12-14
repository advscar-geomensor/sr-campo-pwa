import {
  createProject,
  deleteProject,
  exportProjectJson,
  importProjectJson,
  listProjects,
  saveProject,
  setActiveProjectId,
} from "./project-store.js";
import { triggerDownload } from "./export-bundle.js";

export async function renderProjectsPage(host, ctx) {
  const proj = ctx.getProject();
  const all = await listProjects();

  host.innerHTML = `
    <div class="page-sheet">
      <div class="page-header">
        <div><h3>Projetos &amp; Imóveis</h3><small style="opacity:.7">Dados isolados por fazenda em IndexedDB</small></div>
        <button id="pgClose" class="btn" type="button">Mapa</button>
      </div>
      <div class="page-content">
        <div class="card">
          <div style="font-size:12px;font-weight:600;margin-bottom:8px">Projeto Ativo</div>
          <div class="form-grid" style="margin-bottom:8px">
            <input id="pFarm" class="input-glass" placeholder="Nome da Fazenda / Imóvel" value="${proj.farm || ""}" />
            <input id="pOwner" class="input-glass" placeholder="Proprietário" value="${proj.owner || ""}" />
            <input id="pMat" class="input-glass" placeholder="Matrícula" value="${proj.matricula || ""}" />
            <input id="pCity" class="input-glass" placeholder="Município / UF" value="${proj.city || ""}" />
          </div>
          <div class="field-row">
            <button id="btnSaveProj" class="btn btn-primary" type="button">Salvar Dados</button>
            <button id="btnNewProj" class="btn btn-topo" type="button">+ Novo Projeto</button>
            <button id="btnBackupProj" class="btn" type="button">Backup JSON</button>
            <button id="btnRestoreProj" class="btn" type="button">Importar JSON</button>
            <input id="restoreInput" type="file" accept=".json" hidden />
          </div>
        </div>
        <div class="card">
          <div style="font-size:12px;font-weight:600;margin-bottom:8px">Projetos Salvos (${all.length})</div>
          <div id="projList" class="item-list"></div>
        </div>
      </div>
    </div>`;

  host.querySelector("#pgClose").onclick = () => ctx.closePage();
  host.querySelector("#btnSaveProj").onclick = async () => {
    proj.farm = host.querySelector("#pFarm").value.trim() || "Sem Nome";
    proj.owner = host.querySelector("#pOwner").value.trim();
    proj.matricula = host.querySelector("#pMat").value.trim();
    proj.city = host.querySelector("#pCity").value.trim();
    await saveProject(proj);
    ctx.onProjectChanged(proj);
    renderProjectsPage(host, ctx);
  };

  host.querySelector("#btnNewProj").onclick = async () => {
    const farm = prompt("Nome da Fazenda / Novo Projeto:", "Fazenda Nova");
    if (!farm) return;
    const created = await createProject({ farm });
    ctx.onProjectChanged(created, true);
    renderProjectsPage(host, ctx);
  };

  host.querySelector("#btnBackupProj").onclick = () =>
    triggerDownload(`${proj.farm.replace(/\s+/g, "_")}_backup.json`, exportProjectJson(proj), "application/json");

  host.querySelector("#btnRestoreProj").onclick = () => host.querySelector("#restoreInput").click();
  host.querySelector("#restoreInput").onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const imported = await importProjectJson(await file.text());
      ctx.onProjectChanged(imported, true);
      renderProjectsPage(host, ctx);
    } catch (err) {
      alert(err.message);
    }
  };

  const listEl = host.querySelector("#projList");
  all.forEach((item) => {
    const row = document.createElement("div");
    row.className = "item-row";
    const isCurrent = item.id === proj.id;
    row.innerHTML = `<div style="min-width:0;flex:1"><b>${item.farm}</b>${isCurrent ? ' <span class="pill pill-online">ATIVO</span>' : ""}<div class="mono" style="font-size:10px;opacity:.75">${item.owner || "Sem proprietário"} • Mat. ${item.matricula || "—"}</div></div>`;
    const actions = document.createElement("div");
    actions.className = "field-row";
    if (!isCurrent) {
      const openBtn = document.createElement("button");
      openBtn.className = "btn btn-topo";
      openBtn.textContent = "Abrir";
      openBtn.onclick = () => {
        setActiveProjectId(item.id);
        ctx.onProjectChanged(item, true);
        ctx.closePage();
      };
      actions.appendChild(openBtn);
      if (all.length > 1) {
        const delBtn = document.createElement("button");
        delBtn.className = "btn btn-danger";
        delBtn.textContent = "Excluir";
        delBtn.onclick = async () => {
          await deleteProject(item.id);
          renderProjectsPage(host, ctx);
        };
        actions.appendChild(delBtn);
      }
    }
    row.appendChild(actions);
    listEl.appendChild(row);
  });
}
