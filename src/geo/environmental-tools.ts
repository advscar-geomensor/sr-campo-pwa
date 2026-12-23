import type { ChecklistItem, NtgirClass, SpeciesItem, TreeRecord } from "../types/domain.ts";

export const NTGIR_TOLERANCES: Record<NtgirClass, number> = { M: 0.5, P: 3.0, V: 7.5 };

export const SPECIES_CATALOG: SpeciesItem[] = [
  { popular: "Pequi", scientific: "Caryocar brasiliense", protectedMg: true, note: "Protegida em MG (Lei 10.883/92)", defaultFormFactor: 0.5 },
  { popular: "Ipê-amarelo", scientific: "Handroanthus chrysotrichus", protectedMg: true, note: "Imune de corte em MG (Lei 9.743/88)", defaultFormFactor: 0.55 },
  { popular: "Aroeira-do-sertão", scientific: "Myracrodruon urundeuva", protectedMg: true, note: "Espécie ameaçada / protegida", defaultFormFactor: 0.5 },
  { popular: "Buriti", scientific: "Mauritia flexuosa", protectedMg: true, note: "Indicadora de Vereda / APP hídrica", defaultFormFactor: 0.65 },
  { popular: "Baru", scientific: "Dipteryx alata", protectedMg: false, note: "Nativa do Cerrado", defaultFormFactor: 0.5 },
  { popular: "Copaíba", scientific: "Copaifera langsdorffii", protectedMg: false, note: "Nativa do Cerrado / Mata Ciliar", defaultFormFactor: 0.52 },
  { popular: "Jatobá-do-cerrado", scientific: "Hymenaea stigonocarpa", protectedMg: false, note: "Nativa do Cerrado", defaultFormFactor: 0.5 },
  { popular: "Sucupira-branca", scientific: "Pterodon emarginatus", protectedMg: false, note: "Nativa do Cerrado", defaultFormFactor: 0.5 },
  { popular: "Cagaita", scientific: "Eugenia dysenterica", protectedMg: false, note: "Nativa do Cerrado", defaultFormFactor: 0.45 },
  { popular: "Angico-vermelho", scientific: "Anadenanthera colubrina", protectedMg: false, note: "Nativa", defaultFormFactor: 0.55 },
  { popular: "Eucalipto", scientific: "Eucalyptus spp.", protectedMg: false, note: "Exótica / silvicultura", defaultFormFactor: 0.48 },
  { popular: "Mangueira", scientific: "Mangifera indica", protectedMg: false, note: "Exótica / frutífera", defaultFormFactor: 0.5 },
];

export const DEFAULT_CHECKLIST: ChecklistItem[] = [
  { id: "chk_car", title: "CAR ativo e sem sobreposição de embargos", status: "CONFORME" },
  { id: "chk_rl", title: "Reserva Legal (mín. 20% MG) preservada", status: "CONFORME" },
  { id: "chk_app", title: "APP / Nascentes conforme Lei 12.651/12", status: "MODERADO" },
  { id: "chk_arv", title: "Árvores Protegidas (Pequi, Ipê, Aroeira)", status: "CONFORME" },
  { id: "chk_marcos", title: "Marcos de divisa e cercas conferidos", status: "CONFORME" },
  { id: "chk_passivo", title: "Ausência de erosões, voçorocas ou passivos", status: "CONFORME" },
];

export function createDefaultChecklist(): ChecklistItem[] {
  return DEFAULT_CHECKLIST.map((item) => ({ ...item }));
}

export function capToDap(capCm: number): number {
  return Number.isFinite(capCm) && capCm > 0 ? capCm / Math.PI : 0;
}

export function dapToCap(dapCm: number): number {
  return Number.isFinite(dapCm) && dapCm > 0 ? dapCm * Math.PI : 0;
}

export function calcBasalAreaM2(dapCm: number): number {
  if (!Number.isFinite(dapCm) || dapCm <= 0) return 0;
  const dM = dapCm / 100;
  return (Math.PI * dM * dM) / 4;
}

export function calcEquivalentDapFromStems(stemsCapCm: number[]): { eqDapCm: number; totalBasalM2: number } {
  const valid = stemsCapCm.filter((c) => Number.isFinite(c) && c > 0);
  if (valid.length === 0) return { eqDapCm: 0, totalBasalM2: 0 };
  const totalBasalM2 = valid.reduce((sum, cap) => sum + calcBasalAreaM2(capToDap(cap)), 0);
  const eqDapCm = Math.sqrt((4 * totalBasalM2) / Math.PI) * 100;
  return { eqDapCm, totalBasalM2 };
}

export function calcTreeVolumeM3(dapCm: number, heightM: number, formFactor = 0.5): number {
  if (!Number.isFinite(dapCm) || !Number.isFinite(heightM) || dapCm <= 0 || heightM <= 0) return 0;
  return calcBasalAreaM2(dapCm) * heightM * formFactor;
}

export function classifyNtgirAccuracy(accuracyM: number): NtgirClass {
  if (accuracyM <= NTGIR_TOLERANCES.M) return "M";
  if (accuracyM <= NTGIR_TOLERANCES.P) return "P";
  return "V";
}

export function summarizeInventory(trees: TreeRecord[]): {
  count: number;
  protectedCount: number;
  totalBasalM2: number;
  totalVolM3: number;
} {
  return trees.reduce(
    (acc, t) => ({
      count: acc.count + 1,
      protectedCount: acc.protectedCount + (t.protectedMg ? 1 : 0),
      totalBasalM2: acc.totalBasalM2 + (t.basalM2 || 0),
      totalVolM3: acc.totalVolM3 + (t.volM3 || 0),
    }),
    { count: 0, protectedCount: 0, totalBasalM2: 0, totalVolM3: 0 }
  );
}
