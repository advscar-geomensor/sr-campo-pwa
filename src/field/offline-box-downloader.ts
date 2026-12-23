import L from "leaflet";
import { hasTile, saveArea, saveTile, tileKey } from "../storage/offline-store.ts";
import type { BasemapProvider, GeoFeature, OfflineArea } from "../types/domain.ts";

const MAX_TILES = 2000;
const DIRECT_URLS: Record<BasemapProvider, (z: number, x: number, y: number) => string> = {
  esri: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
  opentopo: (z, x, y) => `https://a.tile.opentopomap.org/${z}/${x}/${y}.png`,
  osm: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
};

export function zoomForOneMeterPerPixel(lat: number): number {
  const cos = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  return Math.max(15, Math.min(18, Math.round(Math.log2(156543.03392 * cos))));
}

function lonToTileX(lon: number, z: number): number {
  return Math.floor(((lon + 180) / 360) * 2 ** z);
}

function latToTileY(lat: number, z: number): number {
  const rad = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** z);
}

export function enumerateBoxTiles(bounds: L.LatLngBounds, zooms: number[]) {
  const sw = bounds.getSouthWest();
  const ne = bounds.getNorthEast();
  const list: Array<{ z: number; x: number; y: number }> = [];
  for (const z of zooms) {
    const xMin = lonToTileX(sw.lng, z);
    const xMax = lonToTileX(ne.lng, z);
    const yMin = latToTileY(ne.lat, z);
    const yMax = latToTileY(sw.lat, z);
    for (let x = xMin; x <= xMax; x++) {
      for (let y = yMin; y <= yMax; y++) list.push({ z, x, y });
    }
  }
  return list;
}

async function fetchWithRetry(url: string, signal: AbortSignal, attempts = 3): Promise<Response> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { signal });
      if (res.ok) return res;
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      if ((err as Error).name === "AbortError") throw err;
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, 250 * 2 ** i));
  }
  throw lastErr;
}

async function fetchTileBlob(provider: BasemapProvider, z: number, x: number, y: number, signal: AbortSignal): Promise<Blob> {
  const proxyUrl = `/api/geo/tile?provider=${provider}&z=${z}&x=${x}&y=${y}`;
  try {
    const res = await fetchWithRetry(proxyUrl, signal, 2);
    const ct = res.headers.get("content-type") || "";
    if (ct.startsWith("image/")) return await res.blob();
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
  }
  const direct = await fetchWithRetry(DIRECT_URLS[provider](z, x, y), signal, 3);
  return await direct.blob();
}

export class OfflineBoxController {
  map: L.Map;
  bounds: L.LatLngBounds | null = null;
  lastInfo: { bounds: L.LatLngBounds; zooms: number[]; count: number; max: number } | null = null;
  boxLayer: L.Rectangle | null = null;
  tempMarkers: L.CircleMarker[] = [];
  abortCtrl: AbortController | null = null;
  private _tapHandler: ((e: L.LeafletMouseEvent) => void) | null = null;

  constructor(map: L.Map) {
    this.map = map;
  }

  setQuickSquare(sideMeters = 1000) {
    const c = this.map.getCenter();
    const dLat = sideMeters / 2 / 111320;
    const dLon = sideMeters / 2 / (111320 * Math.cos((c.lat * Math.PI) / 180));
    return this.applyBounds(L.latLngBounds([c.lat - dLat, c.lng - dLon], [c.lat + dLat, c.lng + dLon]));
  }

  setBufferFromFeatures(features: GeoFeature[], bufferMeters = 150) {
    const pts = features.flatMap((f) => f.coords);
    if (pts.length === 0) throw new Error("Importe uma poligonal KML/GeoJSON primeiro.");
    const b = L.latLngBounds(pts.map((p) => [p.lat, p.lon] as [number, number]));
    const cLat = b.getCenter().lat;
    const dLat = bufferMeters / 111320;
    const dLon = bufferMeters / (111320 * Math.cos((cLat * Math.PI) / 180));
    return this.applyBounds(
      L.latLngBounds([b.getSouth() - dLat, b.getWest() - dLon], [b.getNorth() + dLat, b.getEast() + dLon])
    );
  }

  startTwoTapSelection(onStep?: (step: number) => void, onComplete?: (info: NonNullable<OfflineBoxController["lastInfo"]>) => void) {
    this.cancelTwoTapSelection();
    let corner1: L.LatLng | null = null;
    this.map.getContainer().style.cursor = "crosshair";
    onStep?.(1);

    this._tapHandler = (e: L.LeafletMouseEvent) => {
      if (!corner1) {
        corner1 = e.latlng;
        const m = L.circleMarker(corner1, { radius: 7, color: "#fff", weight: 2, fillColor: "#E87A24", fillOpacity: 1 }).addTo(this.map);
        m.bindTooltip("Canto 1 (SW)", { permanent: true, direction: "top" });
        this.tempMarkers.push(m);
        onStep?.(2);
        return;
      }
      const info = this.applyBounds(L.latLngBounds(corner1, e.latlng));
      this.cancelTwoTapSelection();
      onComplete?.(info);
    };
    this.map.on("click", this._tapHandler);
  }

  cancelTwoTapSelection() {
    if (this._tapHandler) {
      this.map.off("click", this._tapHandler);
      this._tapHandler = null;
    }
    this.tempMarkers.forEach((m) => this.map.removeLayer(m));
    this.tempMarkers = [];
    this.map.getContainer().style.cursor = "";
  }

  applyBounds(bounds: L.LatLngBounds) {
    this.bounds = bounds;
    if (this.boxLayer) this.map.removeLayer(this.boxLayer);
    this.boxLayer = L.rectangle(bounds, { color: "#E87A24", weight: 2.5, dashArray: "6 4", fillOpacity: 0.16 }).addTo(this.map);
    const targetZoom = zoomForOneMeterPerPixel(bounds.getCenter().lat);
    const zooms = [Math.max(14, targetZoom - 2), targetZoom - 1, targetZoom];
    const tiles = enumerateBoxTiles(bounds, zooms);
    this.lastInfo = { bounds, zooms, count: tiles.length, max: MAX_TILES };
    return this.lastInfo;
  }

  cancelDownload() {
    this.abortCtrl?.abort();
  }

  async downloadSelected(opts: {
    provider: BasemapProvider;
    name: string;
    projectId: string | null;
    onProgress?: (p: { done: number; total: number; bytes: number; skipped: number }) => void;
  }): Promise<OfflineArea> {
    if (!this.bounds) throw new Error("Selecione um retângulo no mapa primeiro.");
    const targetZoom = zoomForOneMeterPerPixel(this.bounds.getCenter().lat);
    const zooms = [Math.max(14, targetZoom - 2), targetZoom - 1, targetZoom];
    const queue = enumerateBoxTiles(this.bounds, zooms);
    if (queue.length > MAX_TILES) {
      throw new Error(`Área excede o limite de ${MAX_TILES} tiles (${queue.length}). Selecione um trecho menor.`);
    }

    this.abortCtrl = new AbortController();
    const areaId = `area-${Date.now()}`;
    let done = 0;
    let bytes = 0;
    let skipped = 0;
    let idx = 0;

    const worker = async () => {
      while (idx < queue.length) {
        const item = queue[idx++];
        const key = tileKey(opts.provider, item.z, item.x, item.y);
        if (await hasTile(key)) {
          skipped++;
          done++;
          opts.onProgress?.({ done, total: queue.length, bytes, skipped });
          continue;
        }
        const blob = await fetchTileBlob(opts.provider, item.z, item.x, item.y, this.abortCtrl!.signal);
        bytes += blob.size;
        await saveTile({ key, areaId, blob });
        done++;
        opts.onProgress?.({ done, total: queue.length, bytes, skipped });
      }
    };

    await Promise.all(Array.from({ length: Math.min(6, queue.length) }, worker));

    const area: OfflineArea = {
      id: areaId,
      projectId: opts.projectId,
      name: opts.name || `Trecho ${new Date().toLocaleTimeString("pt-BR")}`,
      provider: opts.provider,
      bounds: { south: this.bounds.getSouth(), west: this.bounds.getWest(), north: this.bounds.getNorth(), east: this.bounds.getEast() },
      zooms,
      tileCount: done,
      bytes,
      createdAt: Date.now(),
    };
    await saveArea(area);
    return area;
  }
}
