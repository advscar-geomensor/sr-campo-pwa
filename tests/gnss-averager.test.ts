import { describe, expect, it } from "vitest";
import { computeWeightedGnssAverage } from "../src/field/gnss-averager.ts";

describe("GNSS Weighted Averager", () => {
  it("weights higher-accuracy samples more strongly and classifies NTGIR", () => {
    const res = computeWeightedGnssAverage([
      { lat: -19.7472, lon: -47.9381, accuracy: 0.4, ts: 1 },
      { lat: -19.7472, lon: -47.9381, accuracy: 0.5, ts: 2 },
      { lat: -19.7480, lon: -47.9390, accuracy: 15.0, ts: 3 },
    ]);
    expect(res.samples).toBe(3);
    expect(res.lat).toBeCloseTo(-19.7472, 4);
    expect(res.ntgir).toBe("M");
  });
});
