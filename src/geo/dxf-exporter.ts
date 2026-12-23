import type { Project, TrackPoint } from "../types/domain.ts";
import { latLonToUtm } from "./utm-math.ts";

const LAYERS = [
  { name: "SR_POLIGONAL", color: 30 },
  { name: "SR_CROQUI_PONTOS", color: 5 },
  { name: "SR_DIVISAS", color: 30 },
  { name: "SR_ARVORES_IEF", color: 3 },
  { name: "SR_TRILHA_GPS", color: 4 },
  { name: "SR_TEXTOS", color: 7 },
];

function dxfHeader(): string {
  const layerEntries = LAYERS.map(
    (l) => `0\nLAYER\n2\n${l.name}\n70\n0\n62\n${l.color}\n6\nCONTINUOUS`
  ).join("\n");
  return [
    "0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1015\n9\n$INSUNITS\n70\n6\n0\nENDSEC",
    `0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n${LAYERS.length}\n${layerEntries}\n0\nENDTAB\n0\nENDSEC`,
    "0\nSECTION\n2\nENTITIES",
  ].join("\n");
}

function dxfPoint(layer: string, x: number, y: number): string {
  return `0\nPOINT\n8\n${layer}\n10\n${x.toFixed(3)}\n20\n${y.toFixed(3)}\n30\n0.000`;
}

function dxfText(layer: string, x: number, y: number, text: string, height = 1.5): string {
  const clean = text.replace(/[\r\n]/g, " ");
  return `0\nTEXT\n8\n${layer}\n10\n${x.toFixed(3)}\n20\n${y.toFixed(3)}\n30\n0.000\n40\n${height}\n1\n${clean}`;
}

function dxfPolyline(layer: string, pts: Array<{ easting: number; northing: number }>, closed: boolean): string {
  if (pts.length < 2) return "";
  const verts = pts.map((p) => `10\n${p.easting.toFixed(3)}\n20\n${p.northing.toFixed(3)}`).join("\n");
  return `0\nLWPOLYLINE\n8\n${layer}\n90\n${pts.length}\n70\n${closed ? 1 : 0}\n${verts}`;
}

export function buildProjectDxf(project: Project, tracks: TrackPoint[] = []): string {
  const zone = project.activeZone?.zone || 23;
  const entities: string[] = [];

  for (const f of project.kmlFeatures || []) {
    const utms = f.coords.map((c) => latLonToUtm(c.lat, c.lon, zone));
    if (f.type === "Polygon" || f.type === "LineString") {
      entities.push(dxfPolyline("SR_POLIGONAL", utms, f.type === "Polygon"));
      for (const hole of f.holes || []) {
        entities.push(dxfPolyline("SR_POLIGONAL", hole.map((c) => latLonToUtm(c.lat, c.lon, zone)), true));
      }
    } else if (f.type === "Point" && utms[0]) {
      entities.push(dxfPoint("SR_POLIGONAL", utms[0].easting, utms[0].northing));
      entities.push(dxfText("SR_TEXTOS", utms[0].easting + 1, utms[0].northing + 1, f.name, 1.5));
    }
  }

  const croquiUtms = (project.croquiPoints || []).map((p) => ({
    ...p,
    utm: latLonToUtm(p.lat, p.lon, zone),
  }));
  if (croquiUtms.length >= 2) {
    entities.push(dxfPolyline("SR_DIVISAS", croquiUtms.map((p) => p.utm), false));
  }
  for (const p of croquiUtms) {
    entities.push(dxfPoint("SR_CROQUI_PONTOS", p.utm.easting, p.utm.northing));
    entities.push(dxfText("SR_TEXTOS", p.utm.easting + 1, p.utm.northing + 1, `${p.code} (${p.boundaryType})`, 1.4));
  }

  (project.trees || []).forEach((t, i) => {
    const u = latLonToUtm(t.lat, t.lon, zone);
    entities.push(dxfPoint("SR_ARVORES_IEF", u.easting, u.northing));
    entities.push(dxfText("SR_TEXTOS", u.easting + 0.8, u.northing + 0.8, `A${i + 1} ${t.popular}`, 1.1));
  });

  if (tracks.length >= 2) {
    entities.push(dxfPolyline("SR_TRILHA_GPS", tracks.map((t) => latLonToUtm(t.lat, t.lon, zone)), false));
  }

  return `${dxfHeader()}\n${entities.filter(Boolean).join("\n")}\n0\nENDSEC\n0\nEOF\n`;
}
