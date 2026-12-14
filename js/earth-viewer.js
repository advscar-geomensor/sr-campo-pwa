import { getTile, tileKey } from "./offline-store.js";
import { evaluatePointsZone, projectPoint } from "./utm-zone-manager.js";

const TILE_URLS = {
  esri: (z, x, y) =>
    `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
  opentopo: (z, x, y) => `https://a.tile.opentopomap.org/${z}/${x}/${y}.png`,
  osm: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
};

const DIVISA_COLORS = {
  Cerca: "#E87A24",
  "Córrego": "#38BDF8",
  Estrada: "#A3A3A3",
  Valo: "#A855F7",
  Muro: "#FACC15",
  "Divisa Seca": "#62915F",
};

class OfflineAwareGridLayer extends L.GridLayer {
  constructor(provider, options) {
    super(options);
    this.provider = provider;
  }

  setProvider(provider) {
    this.provider = provider;
    this.redraw();
  }

  createTile(coords, done) {
    const img = document.createElement("img");
    img.alt = "";
    img.crossOrigin = "anonymous";
    const key = tileKey(this.provider, coords.z, coords.x, coords.y);

    getTile(key)
      .then((blob) => {
        if (blob) {
          const objUrl = URL.createObjectURL(blob);
          img.onload = () => { URL.revokeObjectURL(objUrl); done(null, img); };
          img.onerror = () => { URL.revokeObjectURL(objUrl); done(null, img); };
          img.src = objUrl;
          return;
        }
        img.onload = () => done(null, img);
        img.onerror = () => {
          if (this.provider !== "osm" && !img.dataset.fallback) {
            img.dataset.fallback = "1";
            img.src = TILE_URLS.osm(coords.z, coords.x, coords.y);
          } else {
            done(null, img);
          }
        };
        img.src = TILE_URLS[this.provider](coords.z, coords.x, coords.y);
      })
      .catch(() => done(null, img));
    return img;
  }
}

export class EarthViewer {
  constructor(containerId) {
    this.map = L.map(containerId, { center: [-19.7472, -47.9381], zoom: 13, maxZoom: 19, zoomControl: false });
    L.control.zoom({ position: "bottomright" }).addTo(this.map);
    L.control.scale({ imperial: false, metric: true, position: "bottomright" }).addTo(this.map);

    this.baseLayer = new OfflineAwareGridLayer("esri", { maxZoom: 19 }).addTo(this.map);
    this.kmlLayer = L.featureGroup().addTo(this.map);
    this.croquiLayer = L.featureGroup().addTo(this.map);
    this.treeLayer = L.featureGroup().addTo(this.map);
    this.trackLayer = L.featureGroup().addTo(this.map);
    this.gpsLayer = L.featureGroup().addTo(this.map);
    this.watchId = null;
    this.lastGps = null;
    this._tapCb = null;
  }

  setBasemap(provider) {
    this.baseLayer.setProvider(provider);
  }

  flyTo(lat, lon, zoom = 17) {
    this.map.flyTo([lat, lon], zoom, { duration: 0.55 });
  }

  startSingleTapCapture(onPick) {
    this.cancelSingleTapCapture();
    this.map.getContainer().style.cursor = "crosshair";
    this._tapCb = (e) => {
      this.cancelSingleTapCapture();
      onPick?.({ lat: e.latlng.lat, lon: e.latlng.lng });
    };
    this.map.once("click", this._tapCb);
  }

  cancelSingleTapCapture() {
    if (this._tapCb) {
      this.map.off("click", this._tapCb);
      this._tapCb = null;
    }
    this.map.getContainer().style.cursor = "";
  }

  renderKml(projected, fit = false) {
    this.kmlLayer.clearLayers();
    if (!projected) return;
    for (const f of projected.features) {
      const latLngs = f.vertices.map((v) => [v.lat, v.lon]);
      if (f.type === "Polygon") {
        L.polygon(latLngs, { color: "#E87A24", weight: 2.5, fillColor: "#466B44", fillOpacity: 0.24 }).addTo(this.kmlLayer);
      } else if (f.type === "LineString") {
        L.polyline(latLngs, { color: "#E87A24", weight: 3 }).addTo(this.kmlLayer);
      }
    }
    for (const v of projected.vertices) {
      const m = L.circleMarker([v.lat, v.lon], { radius: 5, color: "#F7F6F2", weight: 2, fillColor: "#E87A24", fillOpacity: 1 });
      m.bindTooltip(v.label, { permanent: projected.vertices.length <= 35, direction: "top", offset: [0, -5] });
      m.bindPopup(`<div class="mono" style="font-size:11px"><b>${v.label}</b><br/>E: ${v.utm.easting.toFixed(3)}<br/>N: ${v.utm.northing.toFixed(3)}<br/>${v.utm.epsg}</div>`);
      m.addTo(this.kmlLayer);
    }
    const b = this.kmlLayer.getBounds();
    if (fit && b.isValid()) this.map.fitBounds(b, { padding: [46, 46] });
  }

  renderCroqui(points = []) {
    this.croquiLayer.clearLayers();
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (i < points.length - 1) {
        const next = points[i + 1];
        const color = DIVISA_COLORS[p.boundaryType] || "#F28E3D";
        L.polyline([[p.lat, p.lon], [next.lat, next.lon]], { color, weight: 3, dashArray: p.boundaryType === "Divisa Seca" ? "6 4" : null }).addTo(this.croquiLayer);
      }
      const utm = projectPoint(p.lat, p.lon);
      const m = L.circleMarker([p.lat, p.lon], { radius: 6, color: "#fff", weight: 2, fillColor: "#132B43", fillOpacity: 1 });
      m.bindTooltip(p.code, { permanent: true, direction: "top", offset: [0, -6] });
      const imgTag = p.photos?.[0]?.dataUrl ? `<br/><img src="${p.photos[0].dataUrl}" style="width:140px;margin-top:4px;border-radius:6px"/>` : "";
      m.bindPopup(`<div class="mono" style="font-size:11px"><b>${p.code}</b> (${p.pointType})<br/>Divisa: ${p.boundaryType}<br/>Confr.: ${p.neighbor || "—"}<br/>E ${utm.easting.toFixed(2)} N ${utm.northing.toFixed(2)}${imgTag}</div>`);
      m.addTo(this.croquiLayer);
    }
  }

  renderTrees(trees = []) {
    this.treeLayer.clearLayers();
    trees.forEach((t, idx) => {
      const m = L.circleMarker([t.lat, t.lon], {
        radius: 6,
        color: t.protectedMg ? "#F28E3D" : "#F7F6F2",
        weight: 2.5,
        fillColor: "#466B44",
        fillOpacity: 1,
      });
      m.bindPopup(`<div class="mono" style="font-size:11px"><b>A${idx + 1}: ${t.popular}</b><br/>DAP: ${t.dapCm.toFixed(1)} cm | Alt: ${t.heightM.toFixed(1)} m<br/>Vol: ${t.volM3.toFixed(4)} m³</div>`);
      m.addTo(this.treeLayer);
    });
  }

  renderTrack(trackPoints = []) {
    this.trackLayer.clearLayers();
    if (trackPoints.length >= 2) {
      L.polyline(trackPoints.map((p) => [p.lat, p.lon]), { color: "#38BDF8", weight: 3 }).addTo(this.trackLayer);
    }
  }

  toggleGps(onUpdate, onError) {
    if (this.watchId !== null) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
      this.gpsLayer.clearLayers();
      return false;
    }
    if (!navigator.geolocation) {
      onError?.("GPS indisponível neste dispositivo.");
      return false;
    }
    let checked = false;
    this.watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        const { latitude: lat, longitude: lon, accuracy } = pos.coords;
        this.lastGps = { lat, lon, accuracy };
        this.gpsLayer.clearLayers();
        L.circle([lat, lon], { radius: accuracy, color: "#E87A24", weight: 1, fillOpacity: 0.12 }).addTo(this.gpsLayer);
        L.circleMarker([lat, lon], { radius: 6, color: "#fff", weight: 2, fillColor: "#466B44", fillOpacity: 1 }).addTo(this.gpsLayer);
        if (!checked) {
          checked = true;
          this.map.setView([lat, lon], 16);
          await evaluatePointsZone([{ lat, lon }], "Posição GPS");
        }
        onUpdate?.({ lat, lon, accuracy, utm: projectPoint(lat, lon) });
      },
      (err) => onError?.(err.message),
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 }
    );
    return true;
  }
}
