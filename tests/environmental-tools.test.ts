import { describe, expect, it } from "vitest";
import { calcBasalAreaM2, calcEquivalentDapFromStems, calcTreeVolumeM3, capToDap } from "../src/geo/environmental-tools.ts";

describe("Environmental Tools (IEF-MG)", () => {
  it("computes DAP, basal area, volume, and multi-stem equivalent DAP", () => {
    const dap = capToDap(100);
    expect(dap).toBeCloseTo(100 / Math.PI, 4);
    const g = calcBasalAreaM2(dap);
    expect(calcTreeVolumeM3(dap, 10, 0.55)).toBeCloseTo(g * 10 * 0.55, 6);

    const multi = calcEquivalentDapFromStems([60, 80]);
    expect(multi.totalBasalM2).toBeCloseTo(calcBasalAreaM2(capToDap(60)) + calcBasalAreaM2(capToDap(80)), 6);
    expect(multi.eqDapCm).toBeGreaterThan(capToDap(80));
  });
});
