// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { parseGeoJsonDocument, parseGpxDocument, parseKmlDocument, parseRtkCsvDocument } from "../src/geo/importers.ts";

describe("Multi-format Geo Importers", () => {
  it("parses KML polygons including innerBoundaryIs holes", () => {
    const kml = `<?xml version="1.0" encoding="UTF-8"?>
    <kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>Gleba A</name>
      <Polygon>
        <outerBoundaryIs><LinearRing><coordinates>-47.94,-19.75,0 -47.93,-19.75,0 -47.93,-19.74,0 -47.94,-19.75,0</coordinates></LinearRing></outerBoundaryIs>
        <innerBoundaryIs><LinearRing><coordinates>-47.936,-19.748,0 -47.934,-19.748,0 -47.934,-19.746,0 -47.936,-19.748,0</coordinates></LinearRing></innerBoundaryIs>
      </Polygon>
    </Placemark></Document></kml>`;
    const feats = parseKmlDocument(kml);
    expect(feats).toHaveLength(1);
    expect(feats[0].type).toBe("Polygon");
    expect(feats[0].coords).toHaveLength(3);
    expect(feats[0].holes).toHaveLength(1);
  });

  it("parses GeoJSON Polygon with holes", () => {
    const gj = JSON.stringify({
      type: "Feature",
      properties: { name: "Talhão 1" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [[-47.94, -19.75], [-47.93, -19.75], [-47.93, -19.74], [-47.94, -19.75]],
          [[-47.936, -19.748], [-47.934, -19.748], [-47.934, -19.746], [-47.936, -19.748]],
        ],
      },
    });
    const feats = parseGeoJsonDocument(gj);
    expect(feats).toHaveLength(1);
    expect(feats[0].holes).toHaveLength(1);
  });

  it("parses GPX waypoints and tracks", () => {
    const gpx = `<gpx><wpt lat="-19.75" lon="-47.94"><name>M01</name></wpt><trk><name>T1</name><trkseg><trkpt lat="-19.75" lon="-47.94"/><trkpt lat="-19.74" lon="-47.93"/></trkseg></trk></gpx>`;
    const feats = parseGpxDocument(gpx);
    expect(feats).toHaveLength(2);
    expect(feats[0].type).toBe("Point");
    expect(feats[1].type).toBe("LineString");
  });

  it("parses RTK CSV in Lat/Lon or UTM", () => {
    const csv = "Nome;Lat;Lon\nM-01;-19.7472;-47.9381\nM-02;-19.7480;-47.9390";
    const feats = parseRtkCsvDocument(csv);
    expect(feats).toHaveLength(2);
    expect(feats[0].name).toBe("M-01");
  });
});
