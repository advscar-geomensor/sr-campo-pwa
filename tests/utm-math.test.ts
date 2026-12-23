import { describe, expect, it } from "vitest";
import {
  calcAzimuthAndDist,
  computeGeodesicAreaM2,
  computePolygonMetrics,
  epsgForZone,
  formatAzimuthGms,
  latLonToUtm,
  utmToLatLon,
} from "../src/geo/utm-math.ts";

describe("SIRGAS 2000 UTM Math", () => {
  it("converts LatLon -> UTM -> LatLon within sub-millimeter precision", () => {
    const lat = -19.7472;
    const lon = -47.9381;
    const utm = latLonToUtm(lat, lon, 23);
    expect(utm.epsg).toBe("EPSG:31983");
    expect(utm.scaleFactor).toBeGreaterThan(0.9995);
    expect(utm.scaleFactor).toBeLessThan(1.001);

    const back = utmToLatLon(utm.easting, utm.northing, utm.zone, utm.hemi);
    expect(Math.abs(back.lat - lat)).toBeLessThan(1e-8);
    expect(Math.abs(back.lon - lon)).toBeLessThan(1e-8);
  });

  it("maps Brazil SIRGAS 2000 EPSG codes for zones 18-25 S/N", () => {
    expect(epsgForZone(18, "S")).toBe("EPSG:31978");
    expect(epsgForZone(22, "S")).toBe("EPSG:31982");
    expect(epsgForZone(23, "S")).toBe("EPSG:31983");
    expect(epsgForZone(21, "N")).toBe("EPSG:31975");
  });

  it("computes planar UTM area subtracting holes and geodesic area", () => {
    const outerUtm = [
      { easting: 200000, northing: 7800000 },
      { easting: 200100, northing: 7800000 },
      { easting: 200100, northing: 7800100 },
      { easting: 200000, northing: 7800100 },
    ];
    const holeUtm = [
      { easting: 200020, northing: 7800020 },
      { easting: 200040, northing: 7800020 },
      { easting: 200040, northing: 7800040 },
      { easting: 200020, northing: 7800040 },
    ];
    const m = computePolygonMetrics(outerUtm, true, [holeUtm]);
    expect(m.areaM2).toBeCloseTo(10000 - 400, 4);
    expect(m.hectares).toBeCloseTo(0.96, 5);
    expect(m.perimeterM).toBeCloseTo(480, 4);

    const geoSquare = [
      { lat: -19.75, lon: -47.94 },
      { lat: -19.75, lon: -47.93 },
      { lat: -19.74, lon: -47.93 },
      { lat: -19.74, lon: -47.94 },
    ];
    const gArea = computeGeodesicAreaM2(geoSquare);
    expect(gArea).toBeGreaterThan(1100000);
    expect(gArea).toBeLessThan(1200000);
  });

  it("computes azimuth and GMS formatting accurately", () => {
    const { az, dist } = calcAzimuthAndDist(100, 100, 100, 200);
    expect(az).toBeCloseTo(0, 6);
    expect(dist).toBeCloseTo(100, 6);
    expect(formatAzimuthGms(45.5)).toBe("045°30'00\"");
  });
});
