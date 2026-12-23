import { classifyNtgirAccuracy } from "../geo/environmental-tools.ts";
import type { NtgirClass } from "../types/domain.ts";

export interface GnssSample {
  lat: number;
  lon: number;
  accuracy: number;
  ts: number;
}

export interface GnssAverageResult {
  lat: number;
  lon: number;
  weightedAccuracyM: number;
  rmsSpreadM: number;
  samples: number;
  ntgir: NtgirClass;
}

export function computeWeightedGnssAverage(samples: GnssSample[]): GnssAverageResult {
  if (!samples || samples.length === 0) {
    throw new Error("Nenhuma amostra GNSS para calcular média.");
  }
  let sumW = 0;
  let sumLat = 0;
  let sumLon = 0;
  let sumAcc = 0;

  for (const s of samples) {
    const acc = Math.max(0.05, Number.isFinite(s.accuracy) ? s.accuracy : 15);
    const w = 1 / (acc * acc);
    sumW += w;
    sumLat += s.lat * w;
    sumLon += s.lon * w;
    sumAcc += acc * w;
  }

  const lat = sumLat / sumW;
  const lon = sumLon / sumW;
  const weightedAccuracyM = sumAcc / sumW;

  const cosLat = Math.cos((lat * Math.PI) / 180);
  let sumSqDist = 0;
  for (const s of samples) {
    const dLatM = (s.lat - lat) * 111320;
    const dLonM = (s.lon - lon) * 111320 * cosLat;
    sumSqDist += dLatM * dLatM + dLonM * dLonM;
  }
  const rmsSpreadM = Math.sqrt(sumSqDist / samples.length);

  return {
    lat,
    lon,
    weightedAccuracyM,
    rmsSpreadM,
    samples: samples.length,
    ntgir: classifyNtgirAccuracy(weightedAccuracyM),
  };
}
