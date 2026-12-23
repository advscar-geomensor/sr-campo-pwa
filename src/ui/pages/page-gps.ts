import { enableCompass } from "../../field/field-nav.ts";
import { recomputeProject } from "../../geo/importers.ts";
import { calcAzimuthAndDist, epsgForZone, parseAngleToDeg, utmToLatLon } from "../../geo/utm-math.ts";
import { getActiveZone, projectPoint, setActiveZone } from "../../geo/utm-zone-manager.ts";
import { clearProjectTrack } from "../../storage/track-store.ts";
import type { Hemisphere, TrackPoint } from "../../types/domain.ts";
import type { AppContext } from "../context.ts";
import { showAlert, showConfirm, showToast } from "../dialogs.ts";
import { el } from "../dom.ts";

function trackDistanceM(pts: TrackPoint[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = projectPoint(pts[i - 1].lat, pts[i - 1].lon);
    const b = projectPoint(pts[i].lat, pts[i].lon);
    total += calcAzimuthAndDist(a.easting, a.northing, b.easting, b.northing).dist;
  }
  return total;
}

export function renderGpsPage(host: HTMLElement, ctx: AppContext): void {
  const proj = ctx.getProject();
  const tracks = ctx.getTracks();
  const z = getActiveZone();
  const kmlVerts = proj.kmlFeatures?.length ? recomputeProject(proj.kmlFeatures, proj.kmlName).vertices : [];
  const targets = [
    ...kmlVerts.map((v) => ({ label: `KML: ${v.label}`, lat: v.lat, lon: v.lon })),
    ...(proj.croquiPoints || []).map((p) => ({ label: `Croqui: ${p.code}`, lat: p.lat, lon: p.lon })),
  ];

  const sheet = el("div", { className: "page-sheet" });
  const closeBtn = el("button", { className: "btn", text: "Mapa", attrs: { type: "button" } });
  closeBtn.onclick = () => ctx.closePage();

  const header = el("div", { className: "page-header" }, [
    el("div", {}, [
      el("h3", { text: "GPS, Bússola & Locação", attrs: { tabindex: "-1" } }),
      el("small", { className: "mono", text: `${proj.farm} • ${z.epsg}`, attrs: { style: "opacity:.75" } }),
    ]),
    closeBtn,
  ]);

  const degRead = el("div", { className: "mono", text: "Bússola: --°", attrs: { style: "font-size:15px;font-weight:700" } });
  const posRead = el("div", { className: "mono", text: "GPS inativo", attrs: { style: "font-size:11px;opacity:.85;margin:4px 0" } });
  const btnGps = el("button", { className: "btn btn-primary", text: ctx.isGpsOn() ? "Parar GPS" : "Ativar GPS", attrs: { type: "button" } });
  const btnCompass = el("button", { className: "btn", text: "Bússola", attrs: { type: "button" } });

  btnGps.onclick = () => { ctx.toggleGps(); renderGpsPage(host, ctx); };
  btnCompass.onclick = async () => {
    const ok = await enableCompass(
      (deg) => { ctx.setHeading(deg); degRead.textContent = `Bússola: ${Math.round(deg)}°`; },
      (msg) => showAlert("Bússola", msg)
    );
    if (ok) btnCompass.textContent = "Bússola Ativa";
  };

  const trkStats = el("div", { className: "mono", text: `${tracks.length} pts • ${trackDistanceM(tracks).toFixed(1)} m`, attrs: { style: "font-size:11px;margin-bottom:8px;opacity:.85" } });
  const btnTrk = el("button", { className: `btn ${ctx.isTracking() ? "btn-danger" : "btn-topo"}`, text: ctx.isTracking() ? "Parar Rastreio" : "Ativar Rastreio + WakeLock", attrs: { type: "button" } });
  const btnTrkClear = el("button", { className: "btn", text: "Limpar", attrs: { type: "button" } });
  btnTrk.onclick = () => { ctx.toggleTracking(); renderGpsPage(host, ctx); };
  btnTrkClear.onclick = async () => {
    if (!(await showConfirm("Limpar Trilha", "Apagar todos os pontos do rastreio GPS?", "Apagar"))) return;
    await clearProjectTrack(proj.id);
    ctx.setTracks([]);
    ctx.viewer.renderTrack([]);
    renderGpsPage(host, ctx);
  };

  const targetSel = el("select", { className: "select-glass", attrs: { style: "margin-bottom:8px" } }, [
    el("option", { text: "Selecione vértice/ponto alvo...", attrs: { value: "" } }),
    ...targets.map((t, i) => el("option", { text: t.label, attrs: { value: String(i) } })),
  ]) as HTMLSelectElement;
  const btnStartStakeout = el("button", { className: "btn btn-primary", text: "Abrir HUD Locação no Mapa", attrs: { type: "button", style: "width:100%" } });
  btnStartStakeout.onclick = () => {
    const idx = Number(targetSel.value);
    if (targetSel.value === "" || !targets[idx]) return showAlert("Locação", "Selecione um vértice ou ponto alvo.");
    const t = targets[idx];
    ctx.closePage();
    ctx.startStakeout(t.label, t.lat, t.lon);
  };

  const zones: Array<{ z: number; h: Hemisphere }> = [18, 19, 20, 21, 22, 23, 24, 25].flatMap((zn) => [
    { z: zn, h: "S" as Hemisphere },
    ...(zn <= 22 ? [{ z: zn, h: "N" as Hemisphere }] : []),
  ]);
  const zoneSel = el("select", { className: "select-glass", attrs: { style: "margin-bottom:8px" } },
    zones.map((zn) => el("option", {
      text: `Zona ${zn.z}${zn.h} (${epsgForZone(zn.z, zn.h)})`,
      attrs: { value: `${zn.z}:${zn.h}`, ...(z.zone === zn.z && z.hemi === zn.h ? { selected: "" } : {}) },
    }))
  ) as HTMLSelectElement;
  zoneSel.onchange = () => {
    const [zn, hm] = zoneSel.value.split(":");
    setActiveZone(Number(zn), hm as Hemisphere, false);
    showToast(`Fuso alterado para ${zn}${hm}`);
  };

  const cLat = el("input", { className: "input-glass", attrs: { placeholder: "Lat / GMS" } }) as HTMLInputElement;
  const cLon = el("input", { className: "input-glass", attrs: { placeholder: "Lon / GMS" } }) as HTMLInputElement;
  const cE = el("input", { className: "input-glass", attrs: { placeholder: "Easting (m)" } }) as HTMLInputElement;
  const cN = el("input", { className: "input-glass", attrs: { placeholder: "Northing (m)" } }) as HTMLInputElement;
  const btnConv = el("button", { className: "btn btn-topo", text: "Converter & Ir no Mapa", attrs: { type: "button" } });
  btnConv.onclick = () => {
    const lat = parseAngleToDeg(cLat.value);
    const lon = parseAngleToDeg(cLon.value);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      const u = projectPoint(lat, lon);
      cE.value = u.easting.toFixed(3);
      cN.value = u.northing.toFixed(3);
      ctx.closePage();
      ctx.viewer.flyTo(lat, lon, 17);
      return;
    }
    const e = Number(cE.value);
    const n = Number(cN.value);
    if (Number.isFinite(e) && Number.isFinite(n)) {
      const az = getActiveZone();
      const ll = utmToLatLon(e, n, az.zone, az.hemi);
      cLat.value = ll.lat.toFixed(6);
      cLon.value = ll.lon.toFixed(6);
      ctx.closePage();
      ctx.viewer.flyTo(ll.lat, ll.lon, 17);
    }
  };

  const refreshLive = () => {
    const gps = ctx.viewer.lastGps;
    if (gps) {
      const u = projectPoint(gps.lat, gps.lon);
      posRead.textContent = `±${gps.accuracy.toFixed(1)}m | E ${u.easting.toFixed(2)} N ${u.northing.toFixed(2)} | k=${u.scaleFactor.toFixed(6)}`;
    }
    const curTrk = ctx.getTracks();
    trkStats.textContent = `${curTrk.length} pts • ${trackDistanceM(curTrk).toFixed(1)} m`;
  };
  ctx.setGpsListener(refreshLive);
  refreshLive();

  const content = el("div", { className: "page-content" }, [
    el("div", { className: "card" }, [degRead, posRead, el("div", { className: "field-row" }, [btnGps, btnCompass])]),
    el("div", { className: "card" }, [el("div", { text: "Rastreio Contínuo (Trilha GPS)", attrs: { style: "font-size:12px;font-weight:600;margin-bottom:6px" } }), trkStats, el("div", { className: "field-row" }, [btnTrk, btnTrkClear])]),
    el("div", { className: "card" }, [el("div", { text: "Locação (HUD Bullseye sobre o Mapa)", attrs: { style: "font-size:12px;font-weight:600;margin-bottom:6px" } }), targetSel, btnStartStakeout]),
    el("div", { className: "card" }, [el("div", { text: "Fuso UTM SIRGAS 2000 & Conversor", attrs: { style: "font-size:12px;font-weight:600;margin-bottom:6px" } }), zoneSel, el("div", { className: "form-grid", attrs: { style: "margin-bottom:6px" } }, [cLat, cLon, cE, cN]), btnConv]),
  ]);

  sheet.append(header, content);
  host.replaceChildren(sheet);
}
