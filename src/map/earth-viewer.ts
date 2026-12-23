import L from "leaflet";
import { calcAzimuthAndDist, computePolygonMetrics } from "../geo/utm-math.ts";
import { evaluatePointsZone, projectAll, projectPoint } from "../geo/utm-zone-manager.ts";
import { getTile, tileKey } from "../storage/offline-store.ts";
import type { BasemapProvider, CroquiPoint, LatLon, ProjectedGeoResult, TrackPoint, TreeRecord } from "../types/domain.ts";

const TILE_URLS: Record<BasemapProvider, (z: number, x: number, y: number) => string> = {
  esri: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
  opentopo: (z, x, y) => `https://a.tile.opentopomap.org/${z}/${x}/${y}.png`,
  osm: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
};

const DIVISA_COLORS: Record<string, string> = {
  Cerca: "#E87A24", "Córrego": "#38BDF8", Estrada: "#A3A3A3",
  Valo: "#A855F7", Muro: "#FACC15", "Divisa Seca": "#62915F",
};

export type LayerKey = "kml" | "croqui" | "trees" | "track";

class OfflineAwareGridLayer extends L.GridLayer {
  provider: BasemapProvider;
  constructor(provider: BasemapProvider, options?: L.GridLayerOptions) {
    super(options);
    this.provider = provider;
  }
  setProvider(provider: BasemapProvider) {
    this.provider = provider;
    this.redraw();
  }
  createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const img = document.createElement("img");
    img.alt = "";
    img.crossOrigin = "anonymous";
    const key = tileKey(this.provider, coords.z, coords.x, coords.y);
    getTile(key)
      .then((blob) => {
        if (blob) {
          const objUrl = URL.createObjectURL(blob);
          img.onload = () => { URL.revokeObjectURL(objUrl); done(undefined, img); };
          img.onerror = () => { URL.revokeObjectURL(objUrl); done(undefined, img); };
          img.src = objUrl;
          return;
        }
        img.onload = () => done(undefined, img);
        img.onerror = () => {
          if (this.provider !== "osm" && !img.dataset.fallback) {
            img.dataset.fallback = "1";
            img.src = TILE_URLS.osm(coords.z, coords.x, coords.y);
          } else {
            done(undefined, img);
          }
        };
        img.src = TILE_URLS[this.provider](coords.z, coords.x, coords.y);
      })
      .catch(() => done(undefined, img));
    return img;
  }
}

export class EarthViewer {
  map: L.Map;
  baseLayer: OfflineAwareGridLayer;
  layers: Record<LayerKey, L.FeatureGroup>;
  gpsLayer = L.featureGroup();
  stakeoutLayer = L.featureGroup();
  measureLayer = L.featureGroup();
  watchId: number | null = null;
  lastGps: { lat: number; lon: number; accuracy: number } | null = null;
  private _tapCb: ((e: L.LeafletMouseEvent) => void) | null = null;
  private _measurePts: LatLon[] = [];
  private _measureCb: ((e: L.LeafletMouseEvent) => void) | null = null;

  constructor(containerId: string) {
    this.map = L.map(containerId, { center: [-19.7472, -47.9381], zoom: 13, maxZoom: 19, zoomControl: false });
    L.control.zoom({ position: "bottomright" }).addTo(this.map);
    L.control.scale({ imperial: false, metric: true, position: "bottomright" }).addTo(this.map);

    this.baseLayer = new OfflineAwareGridLayer("esri", { maxZoom: 19 }).addTo(this.map);
    this.layers = {
      kml: L.featureGroup().addTo(this.map),
      croqui: L.featureGroup().addTo(this.map),
      trees: L.featureGroup().addTo(this.map),
      track: L.featureGroup().addTo(this.map),
    };
    this.gpsLayer.addTo(this.map);
    this.stakeoutLayer.addTo(this.map);
    this.measureLayer.addTo(this.map);
  }

  setBasemap(provider: BasemapProvider) { this.baseLayer.setProvider(provider); }
  flyTo(lat: number, lon: number, zoom = 17) { this.map.flyTo([lat, lon], zoom, { duration: 0.5 }); }

  setLayerVisible(key: LayerKey, visible: boolean) {
    const grp = this.layers[key];
    if (visible && !this.map.hasLayer(grp)) grp.addTo(this.map);
    else if (!visible && this.map.hasLayer(grp)) this.map.removeLayer(grp);
  }

  startSingleTapCapture(onPick: (c: LatLon) => void) {
    this.cancelSingleTapCapture();
    this.map.getContainer().style.cursor = "crosshair";
    this._tapCb = (e: L.LeafletMouseEvent) => {
      this.cancelSingleTapCapture();
      onPick({ lat: e.latlng.lat, lon: e.latlng.lng });
    };
    this.map.once("click", this._tapCb);
  }

  cancelSingleTapCapture() {
    if (this._tapCb) { this.map.off("click", this._tapCb); this._tapCb = null; }
    this.map.getContainer().style.cursor = "";
  }

  startMeasure(onUpdate: (stats: { count: number; totalDistM: number; lastAzDeg: number | null; areaHa: number }) => void) {
    this.stopMeasure();
    this._measurePts = [];
    this.map.getContainer().style.cursor = "crosshair";
    this._measureCb = (e: L.LeafletMouseEvent) => {
      this._measurePts.push({ lat: e.latlng.lat, lon: e.latlng.lng });
      this.measureLayer.clearLayers();
      const lls = this._measurePts.map((p) => [p.lat, p.lon] as [number, number]);
      if (lls.length >= 3) L.polygon(lls, { color: "#E87A24", weight: 2, fillOpacity: 0.14 }).addTo(this.measureLayer);
      else if (lls.length >= 2) L.polyline(lls, { color: "#E87A24", weight: 2.5, dashArray: "5 4" }).addTo(this.measureLayer);
      lls.forEach((ll) => L.circleMarker(ll, { radius: 4, color: "#fff", fillColor: "#E87A24", fillOpacity: 1 }).addTo(this.measureLayer));

      const utms = projectAll(this._measurePts).map((p) => p.utm);
      const metrics = computePolygonMetrics(utms, utms.length >= 3);
      let lastAzDeg: number | null = null;
      if (utms.length >= 2) {
        const a = utms[utms.length - 2];
        const b = utms[utms.length - 1];
        lastAzDeg = calcAzimuthAndDist(a.easting, a.northing, b.easting, b.northing).az;
      }
      onUpdate({ count: this._measurePts.length, totalDistM: metrics.perimeterM, lastAzDeg, areaHa: metrics.hectares });
    };
    this.map.on("click", this._measureCb);
  }

  stopMeasure() {
    if (this._measureCb) { this.map.off("click", this._measureCb); this._measureCb = null; }
    this._measurePts = [];
    this.measureLayer.clearLayers();
    this.map.getContainer().style.cursor = "";
  }

  renderStakeoutGuide(target: LatLon | null) {
    this.stakeoutLayer.clearLayers();
    if (!target) return;
    L.circleMarker([target.lat, target.lon], { radius: 9, color: "#E87A24", weight: 3, fillOpacity: 0.2 }).addTo(this.stakeoutLayer);
    if (this.lastGps) {
      L.polyline([[this.lastGps.lat, this.lastGps.lon], [target.lat, target.lon]], { color: "#E87A24", weight: 2.5, dashArray: "6 6" }).addTo(this.stakeoutLayer);
    }
  }

  renderKml(projected: ProjectedGeoResult | null, fit = false) {
    this.layers.kml.clearLayers();
    if (!projected) return;
    for (const f of projected.features) {
      const outer = f.vertices.map((v) => [v.lat, v.lon] as [number, number]);
      if (f.type === "Polygon") {
        const holes = (f.holes || []).map((h) => h.map((v) => [v.lat, v.lon] as [number, number]));
        L.polygon([outer, ...holes], { color: "#E87A24", weight: 2.5, fillColor: "#466B44", fillOpacity: 0.24 }).addTo(this.layers.kml);
      } else if (f.type === "LineString") {
        L.polyline(outer, { color: "#E87A24", weight: 3 }).addTo(this.layers.kml);
      }
    }
    for (const v of projected.vertices) {
      const m = L.circleMarker([v.lat, v.lon], { radius: 5, color: "#F7F6F2", weight: 2, fillColor: "#E87A24", fillOpacity: 1 });
      m.bindTooltip(v.label, { permanent: projected.vertices.length <= 35, direction: "top", offset: [0, -5] });
      m.bindPopup(`<div class="mono" style="font-size:11px"><b>${v.label}</b><br/>E: ${v.utm.easting.toFixed(3)}<br/>N: ${v.utm.northing.toFixed(3)}<br/>${v.utm.epsg}</div>`);
      m.addTo(this.layers.kml);
    }
    const b = this.layers.kml.getBounds();
    if (fit && b.isValid()) this.map.fitBounds(b, { padding: [46, 46] });
  }

  renderCroqui(points: CroquiPoint[] = [], onSelect?: (pt: CroquiPoint, idx: number) => void) {
    this.layers.croqui.clearLayers();
    points.forEach((p, i) => {
      if (i < points.length - 1) {
        const next = points[i + 1];
        const color = DIVISA_COLORS[p.boundaryType] || "#F28E3D";
        L.polyline([[p.lat, p.lon], [next.lat, next.lon]], { color, weight: 3, dashArray: p.boundaryType === "Divisa Seca" ? "6 4" : undefined }).addTo(this.layers.croqui);
      }
      const utm = projectPoint(p.lat, p.lon);
      const m = L.circleMarker([p.lat, p.lon], { radius: 6, color: "#fff", weight: 2, fillColor: "#132B43", fillOpacity: 1 });
      m.bindTooltip(p.code, { permanent: true, direction: "top", offset: [0, -6] });
      m.on("click", () => onSelect?.(p, i));
      m.bindPopup(`<div class="mono" style="font-size:11px"><b>${p.code}</b> (${p.pointType})<br/>E ${utm.easting.toFixed(2)} N ${utm.northing.toFixed(2)}</div>`);
      m.addTo(this.layers.croqui);
    });
  }

  renderTrees(trees: TreeRecord[] = [], onSelect?: (t: TreeRecord, idx: number) => void) {
    this.layers.trees.clearLayers();
    trees.forEach((t, idx) => {
      const m = L.circleMarker([t.lat, t.lon], { radius: 6, color: t.protectedMg ? "#F28E3D" : "#F7F6F2", weight: 2.5, fillColor: "#466B44", fillOpacity: 1 });
      m.on("click", () => onSelect?.(t, idx));
      m.bindPopup(`<div class="mono" style="font-size:11px"><b>A${idx + 1}: ${t.popular}</b><br/>DAP: ${t.dapCm.toFixed(1)} cm | Vol: ${t.volM3.toFixed(4)} m³</div>`);
      m.addTo(this.layers.trees);
    });
  }

  renderTrack(trackPoints: TrackPoint[] = []) {
    this.layers.track.clearLayers();
    if (trackPoints.length >= 2) {
      L.polyline(trackPoints.map((p) => [p.lat, p.lon] as [number, number]), { color: "#38BDF8", weight: 3 }).addTo(this.layers.track);
    }
  }

  toggleGps(onUpdate: (data: { lat: number; lon: number; accuracy: number; utm: ReturnType<typeof projectPoint> }) => void, onError: (msg: string) => void): boolean {
    if (this.watchId !== null) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
      this.gpsLayer.clearLayers();
      return false;
    }
    if (!navigator.geolocation) {
      onError("GPS indisponível neste dispositivo.");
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
        onUpdate({ lat, lon, accuracy, utm: projectPoint(lat, lon) });
      },
      (err) => onError(err.message),
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 }
    );
    return true;
  }
}
