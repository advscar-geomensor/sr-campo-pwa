import { getTile, tileKey } from "./offline-store.js";
import { evaluatePointsZone, projectPoint } from "./utm-zone-manager.js";

const TILE_URLS = {
  esri: (z, x, y) =>
    `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
  opentopo: (z, x, y) => `https://a.tile.opentopomap.org/${z}/${x}/${y}.png`,
  osm: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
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
    this.map = L.map(containerId, {
      center: [-19.7472, -47.9381], // Uberaba/MG
      zoom: 13,
      maxZoom: 19,
      zoomControl: false,
    });

    L.control.zoom({ position: "bottomright" }).addTo(this.map);
    L.control.scale({ imperial: false, metric: true, position: "bottomright" }).addTo(this.map);

    this.baseLayer = new OfflineAwareGridLayer("esri", { maxZoom: 19 }).addTo(this.map);
    this.projectLayer = L.featureGroup().addTo(this.map);
    this.waypointLayer = L.featureGroup().addTo(this.map);
    this.gpsLayer = L.featureGroup().addTo(this.map);
    this.watchId = null;
    this.lastGps = null;
  }

  setBasemap(provider) {
    this.baseLayer.setProvider(provider);
  }

  renderProject(project) {
    this.projectLayer.clearLayers();

    for (const f of project.features) {
      const latLngs = f.vertices.map((v) => [v.lat, v.lon]);
      if (f.type === "Polygon") {
        L.polygon(latLngs, { color: "#F27D26", weight: 2.5, fillColor: "#3B6B43", fillOpacity: 0.25 }).addTo(this.projectLayer);
      } else if (f.type === "LineString") {
        L.polyline(latLngs, { color: "#F27D26", weight: 3 }).addTo(this.projectLayer);
      }
    }

    for (const v of project.vertices) {
      const marker = L.circleMarker([v.lat, v.lon], {
        radius: 6,
        color: "#F5F5F7",
        weight: 2,
        fillColor: "#F27D26",
        fillOpacity: 1,
      });
      marker.bindTooltip(v.label, { permanent: project.vertices.length <= 40, direction: "top", offset: [0, -6] });
      marker.bindPopup(
        `<div class="mono" style="font-size:12px"><strong>${v.label}</strong> (${v.featureName})<br/>E: ${v.utm.easting.toFixed(3)} m<br/>N: ${v.utm.northing.toFixed(3)} m<br/>Zona ${v.utm.zone}${v.utm.hemi} • ${v.utm.epsg}</div>`
      );
      marker.addTo(this.projectLayer);
    }

    const bounds = this.projectLayer.getBounds();
    if (bounds.isValid()) this.map.fitBounds(bounds, { padding: [48, 48] });
  }

  flyTo(lat, lon, zoom = 17) {
    this.map.flyTo([lat, lon], zoom, { duration: 0.6 });
  }

  addWaypoint(lat, lon, label) {
    const utm = projectPoint(lat, lon);
    const m = L.circleMarker([lat, lon], {
      radius: 7,
      color: "#fff",
      weight: 2,
      fillColor: "#3B6B43",
      fillOpacity: 0.95,
    });
    m.bindPopup(
      `<div class="mono" style="font-size:12px"><strong>${label}</strong><br/>E: ${utm.easting.toFixed(3)} m<br/>N: ${utm.northing.toFixed(3)} m<br/>${utm.epsg}</div>`
    );
    m.addTo(this.waypointLayer);
    return { lat, lon, label, utm };
  }

  toggleGps(onUpdate, onError) {
    if (this.watchId !== null) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
      this.gpsLayer.clearLayers();
      return false;
    }
    if (!navigator.geolocation) {
      onError?.("Geolocalização indisponível neste dispositivo.");
      return false;
    }
    let checkedBoundary = false;
    this.watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        const { latitude: lat, longitude: lon, accuracy } = pos.coords;
        this.lastGps = { lat, lon, accuracy };
        this.gpsLayer.clearLayers();
        L.circle([lat, lon], { radius: accuracy, color: "#F27D26", weight: 1, fillOpacity: 0.12 }).addTo(this.gpsLayer);
        L.circleMarker([lat, lon], { radius: 6, color: "#fff", weight: 2, fillColor: "#3B6B43", fillOpacity: 1 }).addTo(this.gpsLayer);

        if (!checkedBoundary) {
          checkedBoundary = true;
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
