import { computeNavigationVector, enableCompass, triggerArrivalFeedback } from "./field-nav.js";
import { recomputeProject } from "./kml-importer.js";
import { saveProject } from "./project-store.js";
import { calcAzimuthAndDist, formatAzimuthGms, parseAngleToDeg, utmToLatLon } from "./utm-math.js";
import { getActiveZone, projectPoint, setActiveZone } from "./utm-zone-manager.js";

function trackDistanceM(pts) {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = projectPoint(pts[i - 1].lat, pts[i - 1].lon);
    const b = projectPoint(pts[i].lat, pts[i].lon);
    total += calcAzimuthAndDist(a.easting, a.northing, b.easting, b.northing).dist;
  }
  return total;
}

export function renderGpsPage(host, ctx) {
  const proj = ctx.getProject();
  const z = getActiveZone();
  const kmlVerts = proj.kmlFeatures?.length ? recomputeProject(proj.kmlFeatures, proj.kmlName).vertices : [];
  const targets = [
    ...kmlVerts.map((v) => ({ label: `KML: ${v.label}`, utm: v.utm })),
    ...(proj.croquiPoints || []).map((p) => ({ label: `Croqui: ${p.code}`, utm: projectPoint(p.lat, p.lon) })),
  ];

  host.innerHTML = `
    <div class="page-sheet">
      <div class="page-header">
        <div><h3>GPS, Bússola &amp; Rastreio</h3><small class="mono" style="opacity:.7">${proj.farm}</small></div>
        <button id="pgClose" class="btn" type="button">Mapa</button>
      </div>
      <div class="page-content">
        <div class="card compass-wrap">
          <svg id="gpsCompassDial" class="compass-dial" viewBox="0 0 80 80">
            <circle cx="40" cy="40" r="36" fill="none" stroke="#F7F6F2" stroke-opacity="0.25" stroke-width="2"/>
            <polygon points="40,8 46,38 40,32 34,38" fill="#E87A24"/>
            <polygon points="40,72 46,42 40,48 34,42" fill="#F7F6F2" fill-opacity="0.45"/>
            <text x="40" y="21" text-anchor="middle" fill="#F7F6F2" font-size="9" font-weight="700">N</text>
          </svg>
          <div style="flex:1">
            <div id="gpsDegRead" class="mono" style="font-size:15px;font-weight:700">Bússola: --°</div>
            <div id="gpsPosRead" class="mono" style="font-size:11px;opacity:.8;margin:4px 0">GPS inativo</div>
            <div class="field-row">
              <button id="btnGpsToggle" class="btn btn-primary" type="button">${ctx.isGpsOn() ? "Parar GPS" : "Ativar GPS"}</button>
              <button id="btnCompassOn" class="btn" type="button">Bússola</button>
            </div>
          </div>
        </div>
        <div class="card">
          <div style="font-size:12px;font-weight:600;margin-bottom:6px">Rastreio Contínuo (Trilha KML)</div>
          <div id="trkStats" class="mono" style="font-size:11px;margin-bottom:8px;opacity:.85">${proj.trackPoints.length} pts • ${trackDistanceM(proj.trackPoints).toFixed(1)} m</div>
          <div class="field-row">
            <button id="btnTrkToggle" class="btn ${ctx.isTracking() ? "btn-danger" : "btn-topo"}" type="button">${ctx.isTracking() ? "Parar Rastreio" : "Ativar Rastreio Contínuo"}</button>
            <button id="btnTrkClear" class="btn" type="button">Limpar</button>
          </div>
        </div>
        <div class="card">
          <div style="font-size:12px;font-weight:600;margin-bottom:6px">Locação (Ir até o Ponto)</div>
          <select id="gpsTarget" class="select-glass" style="margin-bottom:6px"><option value="">Selecione vértice/ponto alvo...</option>${targets.map((t) => `<option value="${t.utm.easting},${t.utm.northing}">${t.label}</option>`).join("")}</select>
          <div id="gpsNavRead" class="mono" style="font-size:11px;opacity:.88">Selecione um alvo e ative o GPS.</div>
        </div>
        <div class="card">
          <div style="font-size:12px;font-weight:600;margin-bottom:6px">Fuso UTM &amp; Conversor Geo ↔ UTM</div>
          <select id="gpsZone" class="select-glass" style="margin-bottom:8px">
            ${[21, 22, 23, 24].map((zn) => `<option value="${zn}" ${z.zone === zn ? "selected" : ""}>Zona ${zn}S (EPSG:319${60 + zn})</option>`).join("")}
          </select>
          <div class="form-grid" style="margin-bottom:6px">
            <input id="cLat" class="input-glass" placeholder="Lat / GMS" />
            <input id="cLon" class="input-glass" placeholder="Lon / GMS" />
            <input id="cE" class="input-glass" placeholder="Easting (m)" />
            <input id="cN" class="input-glass" placeholder="Northing (m)" />
          </div>
          <button id="btnConv" class="btn btn-topo" type="button">Converter &amp; Ir no Mapa</button>
        </div>
      </div>
    </div>`;

  host.querySelector("#pgClose").onclick = () => ctx.closePage();
  host.querySelector("#btnGpsToggle").onclick = () => {
    ctx.toggleGps();
    renderGpsPage(host, ctx);
  };

  host.querySelector("#btnCompassOn").onclick = async () => {
    const ok = await enableCompass(
      (deg) => {
        ctx.setHeading(deg);
        const dial = host.querySelector("#gpsCompassDial");
        const read = host.querySelector("#gpsDegRead");
        if (dial) dial.style.transform = `rotate(${-deg}deg)`;
        if (read) read.textContent = `Bússola: ${Math.round(deg)}°`;
      },
      (msg) => alert(msg)
    );
    if (ok) host.querySelector("#btnCompassOn").textContent = "Bússola Ativa";
  };

  host.querySelector("#btnTrkToggle").onclick = () => {
    ctx.toggleTracking();
    renderGpsPage(host, ctx);
  };
  host.querySelector("#btnTrkClear").onclick = async () => {
    proj.trackPoints = [];
    await saveProject(proj);
    ctx.viewer.renderTrack([]);
    renderGpsPage(host, ctx);
  };

  host.querySelector("#gpsZone").onchange = (e) => setActiveZone(Number(e.target.value), "S", false);
  host.querySelector("#btnConv").onclick = () => {
    const lat = parseAngleToDeg(host.querySelector("#cLat").value);
    const lon = parseAngleToDeg(host.querySelector("#cLon").value);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      const u = projectPoint(lat, lon);
      host.querySelector("#cE").value = u.easting.toFixed(3);
      host.querySelector("#cN").value = u.northing.toFixed(3);
      ctx.closePage();
      ctx.viewer.flyTo(lat, lon, 17);
      return;
    }
    const e = Number(host.querySelector("#cE").value);
    const n = Number(host.querySelector("#cN").value);
    if (Number.isFinite(e) && Number.isFinite(n)) {
      const az = getActiveZone();
      const ll = utmToLatLon(e, n, az.zone, az.hemi);
      host.querySelector("#cLat").value = ll.lat.toFixed(6);
      host.querySelector("#cLon").value = ll.lon.toFixed(6);
      ctx.closePage();
      ctx.viewer.flyTo(ll.lat, ll.lon, 17);
    }
  };

  const refreshLive = () => {
    const gps = ctx.viewer.lastGps;
    const posEl = host.querySelector("#gpsPosRead");
    if (gps && posEl) {
      const u = projectPoint(gps.lat, gps.lon);
      posEl.textContent = `±${gps.accuracy.toFixed(1)}m | E ${u.easting.toFixed(2)} N ${u.northing.toFixed(2)}`;
      const tVal = host.querySelector("#gpsTarget")?.value;
      const navEl = host.querySelector("#gpsNavRead");
      if (tVal && navEl) {
        const [te, tn] = tVal.split(",").map(Number);
        const v = computeNavigationVector(u, { easting: te, northing: tn }, ctx.getHeading());
        navEl.textContent = `Dist: ${v.distM.toFixed(2)} m | Az: ${formatAzimuthGms(v.targetAzDeg)}${v.precisionMode ? " • BULLSEYE <15m" : ""}`;
        if (v.arrived) triggerArrivalFeedback();
      }
    }
    const trkEl = host.querySelector("#trkStats");
    if (trkEl) trkEl.textContent = `${proj.trackPoints.length} pts • ${trackDistanceM(proj.trackPoints).toFixed(1)} m`;
  };
  ctx.setGpsListener(refreshLive);
  refreshLive();
}
