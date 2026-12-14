export const NTGIR_TOLERANCES = { M: 0.5, P: 3.0, V: 7.5 };

export const SPECIES_CATALOG = [
  { popular: "Pequi", scientific: "Caryocar brasiliense", protectedMg: true, note: "Protegida em MG (Lei 10.883/92)" },
  { popular: "Ipê-amarelo", scientific: "Handroanthus chrysotrichus", protectedMg: true, note: "Imune de corte em MG (Lei 9.743/88)" },
  { popular: "Aroeira-do-sertão", scientific: "Myracrodruon urundeuva", protectedMg: true, note: "Espécie ameaçada / protegida" },
  { popular: "Buriti", scientific: "Mauritia flexuosa", protectedMg: true, note: "Indicadora de Vereda / APP hídrica" },
  { popular: "Baru", scientific: "Dipteryx alata", protectedMg: false, note: "Nativa do Cerrado" },
  { popular: "Copaíba", scientific: "Copaifera langsdorffii", protectedMg: false, note: "Nativa do Cerrado / Mata Ciliar" },
  { popular: "Jatobá-do-cerrado", scientific: "Hymenaea stigonocarpa", protectedMg: false, note: "Nativa do Cerrado" },
  { popular: "Sucupira-branca", scientific: "Pterodon emarginatus", protectedMg: false, note: "Nativa do Cerrado" },
  { popular: "Cagaita", scientific: "Eugenia dysenterica", protectedMg: false, note: "Nativa do Cerrado" },
  { popular: "Angico-vermelho", scientific: "Anadenanthera colubrina", protectedMg: false, note: "Nativa" },
  { popular: "Eucalipto", scientific: "Eucalyptus spp.", protectedMg: false, note: "Exótica / silvicultura" },
  { popular: "Mangueira", scientific: "Mangifera indica", protectedMg: false, note: "Exótica / frutífera" },
];

export const DEFAULT_CHECKLIST = [
  { id: "chk_car", title: "CAR ativo e sem sobreposição de embargos", status: "CONFORME" },
  { id: "chk_rl", title: "Reserva Legal (mín. 20% MG) preservada", status: "CONFORME" },
  { id: "chk_app", title: "APP / Nascentes conforme Lei 12.651/12", status: "MODERADO" },
  { id: "chk_arv", title: "Árvores Protegidas (Pequi, Ipê, Aroeira)", status: "CONFORME" },
  { id: "chk_marcos", title: "Marcos de divisa e cercas conferidos", status: "CONFORME" },
  { id: "chk_passivo", title: "Ausência de erosões, voçorocas ou passivos", status: "CONFORME" },
];

export function createDefaultChecklist() {
  return DEFAULT_CHECKLIST.map((item) => ({ ...item }));
}

export function capToDap(capCm) {
  return Number.isFinite(capCm) && capCm > 0 ? capCm / Math.PI : 0;
}

export function dapToCap(dapCm) {
  return Number.isFinite(dapCm) && dapCm > 0 ? dapCm * Math.PI : 0;
}

export function calcBasalAreaM2(dapCm) {
  if (!Number.isFinite(dapCm) || dapCm <= 0) return 0;
  const dM = dapCm / 100;
  return (Math.PI * dM * dM) / 4;
}

export function calcTreeVolumeM3(dapCm, heightM, formFactor = 0.5) {
  if (!Number.isFinite(dapCm) || !Number.isFinite(heightM) || dapCm <= 0 || heightM <= 0) return 0;
  return calcBasalAreaM2(dapCm) * heightM * formFactor;
}
