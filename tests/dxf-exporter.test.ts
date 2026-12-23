import { describe, expect, it } from "vitest";
import { buildProjectDxf } from "../src/geo/dxf-exporter.ts";
import { createBlankProject } from "../src/storage/project-store.ts";

describe("CAD DXF Exporter", () => {
  it("generates valid ASCII DXF with SIRGAS 2000 UTM layers and entities", () => {
    const proj = createBlankProject({ farm: "Fazenda Teste" });
    proj.croquiPoints.push(
      { id: "1", code: "M-01", pointType: "Marco (M)", boundaryType: "Cerca", neighbor: "João", obs: "", lat: -19.7472, lon: -47.9381, photoIds: [], createdAt: 1 },
      { id: "2", code: "M-02", pointType: "Marco (M)", boundaryType: "Cerca", neighbor: "João", obs: "", lat: -19.7482, lon: -47.9371, photoIds: [], createdAt: 2 }
    );
    const dxf = buildProjectDxf(proj, []);
    expect(dxf).toContain("SECTION");
    expect(dxf).toContain("SR_CROQUI_PONTOS");
    expect(dxf).toContain("SR_DIVISAS");
    expect(dxf).toContain("LWPOLYLINE");
    expect(dxf).toContain("M-01 (Cerca)");
    expect(dxf.trim().endsWith("EOF")).toBe(true);
  });
});
