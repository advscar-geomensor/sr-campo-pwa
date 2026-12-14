import { saveArea, saveTile, tileKey } from "./offline-store.js";

const MAX_TILES = 2000;
const DIRECT_URLS = {
  esri: (z, x, y) =>
    `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
  opentopo: (z, x, y) => `https://a.tile.opentopomap.org/${z}/${x}/${y}.png`,
  osm: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
};

export function zoomForOneMeterPerPixel(lat) {
  const cos = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const raw = Math.log2(156543.03392 * cos);
  return Math.max(15, Math.min(18, Math.round(raw)));
}

function lonToTileX(lon, z) {
  return Math.floor(((lon + 180) / 360) * 2 ** z);
}

function latToTileY(lat, z) {
  const rad = (lat * Math.PI) / 180;
  return Math.floor(
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** z
  );
}

export function enumerateBoxTiles(bounds, zooms) {
  const sw = bounds.getSouthWest();
  const ne = bounds.getNorthEast();
  const list = [];
  for (const z of zooms) {
    const xMin = lonToTileX(sw.lng, z);
    const xMax = lonToTileX(ne.lng, z);
    const yMin = latToTileY(ne.lat, z);
    const yMax = latToTileY(sw.lat, z);
    for (let x = xMin; x <= xMax; x++) {
      for (let y = yMin; y <= yMax; y++) {
        list.push({ z, x, y });
      }
    }
  }
  return list;
}

async function fetchTileBlob(provider, z, x, y, signal) {
  const proxyUrl = `/api/geo/tile?provider=${provider}&z=${z}&x=${x}&y=${y}`;
  try {
    const res = await fetch(proxyUrl, { signal });
    const ct = res.headers.get("content-type") || "";
    if (res.ok && ct.startsWith("image/")) return await res.blob();
  } catch (err) {
    if (err.name === "AbortError") throw err;
  }
  const direct = await fetch(DIRECT_URLS[provider](z, x, y), { signal });
  if (!direct.ok) throw new Error(`HTTP ${direct.status}`);
  return await direct.blob();
}

export class OfflineBoxController {
  constructor(map) {
    this.map = map;
    this.bounds = null;
    this.boxLayer = null;
    this.drawing = false;
    this.startLatLng = null;
    this.abortCtrl = null;
    this.onSelectionChange = null;
  }

  setQuickSquare(sideMeters = 1000) {
    const c = this.map.getCenter();
    const dLat = (sideMeters / 2) / 111320;
    const dLon = (sideMeters / 2) / (111320 * Math.cos((c.lat * Math.PI) / 180));
    const bounds = L.latLngBounds([c.lat - dLat, c.lng - dLon], [c.lat + dLat, c.lng + dLon]);
    this.applyBounds(bounds);
  }

  startDraw() {
    this.stopDraw();
    this.drawing = true;
    this.map.dragging.disable();
    this.map.getContainer().style.cursor = "crosshair";

    this._onDown = (e) => {
      this.startLatLng = e.latlng;
      this.applyBounds(L.latLngBounds(this.startLatLng, this.startLatLng));
    };
    this._onMove = (e) => {
      if (!this.startLatLng) return;
      this.applyBounds(L.latLngBounds(this.startLatLng, e.latlng));
    };
    this._onUp = () => {
      this.startLatLng = null;
      this.stopDraw();
    };

    this.map.on("mousedown", this._onDown);
    this.map.on("mousemove", this._onMove);
    this.map.on("mouseup", this._onUp);
  }

  stopDraw() {
    if (!this.drawing) return;
    this.drawing = false;
    this.map.dragging.enable();
    this.map.getContainer().style.cursor = "";
    this.map.off("mousedown", this._onDown);
    this.map.off("mousemove", this._onMove);
    this.map.off("mouseup", this._onUp);
  }

  applyBounds(bounds) {
    this.bounds = bounds;
    if (this.boxLayer) this.map.removeLayer(this.boxLayer);
    this.boxLayer = L.rectangle(bounds, {
      color: "#F27D26",
      weight: 2,
      dashArray: "6 4",
      fillOpacity: 0.14,
    }).addTo(this.map);

    const targetZoom = zoomForOneMeterPerPixel(bounds.getCenter().lat);
    const zooms = [Math.max(14, targetZoom - 2), targetZoom - 1, targetZoom];
    const tiles = enumerateBoxTiles(bounds, zooms);
    this.onSelectionChange?.({ bounds, zooms, count: tiles.length, max: MAX_TILES });
  }

  cancelDownload() {
    this.abortCtrl?.abort();
  }

  async downloadSelected({ provider, name, onProgress }) {
    if (!this.bounds) throw new Error("Desenhe ou selecione um quadrado no mapa.");
    const targetZoom = zoomForOneMeterPerPixel(this.bounds.getCenter().lat);
    const zooms = [Math.max(14, targetZoom - 2), targetZoom - 1, targetZoom];
    const queue = enumerateBoxTiles(this.bounds, zooms);

    if (queue.length > MAX_TILES) {
      throw new Error(`Área excede o limite de ${MAX_TILES} tiles (${queue.length}). Reduza o quadrado.`);
    }

    this.abortCtrl = new AbortController();
    const areaId = `area-${Date.now()}`;
    let done = 0;
    let bytes = 0;
    let idx = 0;

    const worker = async () => {
      while (idx < queue.length) {
        const item = queue[idx++];
        const blob = await fetchTileBlob(provider, item.z, item.x, item.y, this.abortCtrl.signal);
        bytes += blob.size;
        await saveTile({ key: tileKey(provider, item.z, item.x, item.y), areaId, blob });
        done++;
        onProgress?.({ done, total: queue.length, bytes });
      }
    };

    const workers = Array.from({ length: Math.min(6, queue.length) }, worker);
    await Promise.all(workers);

    const area = {
      id: areaId,
      name: name || `Trecho ${new Date().toLocaleTimeString("pt-BR")}`,
      provider,
      bounds: {
        south: this.bounds.getSouth(),
        west: this.bounds.getWest(),
        north: this.bounds.getNorth(),
        east: this.bounds.getEast(),
      },
      zooms,
      tileCount: done,
      bytes,
      createdAt: Date.now(),
    };
    await saveArea(area);
    return area;
  }
}
