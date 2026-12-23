export type Hemisphere = "S" | "N";
export type BasemapProvider = "esri" | "opentopo" | "osm";
export type ChecklistStatus = "CONFORME" | "MODERADO" | "CRÍTICO";
export type NtgirClass = "M" | "P" | "V";

export interface LatLon {
  lat: number;
  lon: number;
  alt?: number;
}

export interface UtmCoord {
  easting: number;
  northing: number;
  zone: number;
  naturalZone: number;
  hemi: Hemisphere;
  epsg: string;
  extrapolated: boolean;
  scaleFactor: number;
  convergenceDeg: number;
}

export interface ZoneInfo {
  zone: number;
  hemi: Hemisphere;
  epsg: string;
  extrapolated: boolean;
}

export interface PolygonMetrics {
  areaM2: number;
  geodesicAreaM2: number;
  hectares: number;
  geodesicHectares: number;
  alqueireMineiro: number;
  alqueirePaulista: number;
  perimeterM: number;
}

export interface GeoFeature {
  type: "Polygon" | "LineString" | "Point";
  name: string;
  coords: LatLon[];
  holes?: LatLon[][];
}

export interface ProjectedVertex extends LatLon {
  label: string;
  featureName: string;
  utm: UtmCoord;
}

export interface ProjectedFeature extends GeoFeature {
  vertices: ProjectedVertex[];
  metrics: PolygonMetrics;
}

export interface ProjectedGeoResult {
  fileName: string;
  zoneInfo: ZoneInfo;
  features: ProjectedFeature[];
  vertices: ProjectedVertex[];
  totals: PolygonMetrics;
}

export interface CroquiPoint {
  id: string;
  code: string;
  pointType: string;
  boundaryType: string;
  neighbor: string;
  obs: string;
  lat: number;
  lon: number;
  accuracyM?: number;
  avgSamples?: number;
  ntgir?: NtgirClass;
  photoIds: string[];
  createdAt: number;
}

export interface SpeciesItem {
  id?: string;
  popular: string;
  scientific: string;
  protectedMg: boolean;
  note: string;
  defaultFormFactor?: number;
  custom?: boolean;
}

export interface TreeRecord {
  id: string;
  popular: string;
  scientific: string;
  protectedMg: boolean;
  note: string;
  capCm: number;
  dapCm: number;
  stemsCapCm?: number[];
  heightM: number;
  formFactor: number;
  basalM2: number;
  volM3: number;
  lat: number;
  lon: number;
  notes?: string;
  createdAt: number;
}

export interface TrackPoint {
  id?: number;
  projectId: string;
  lat: number;
  lon: number;
  alt?: number;
  accuracy?: number;
  ts: number;
}

export interface MediaAsset {
  id: string;
  projectId: string;
  blob: Blob;
  thumbBlob: Blob;
  name: string;
  label: string;
  lat?: number;
  lon?: number;
  accuracy?: number;
  heading?: number;
  createdAt: number;
}

export interface ChecklistItem {
  id: string;
  title: string;
  status: ChecklistStatus;
}

export interface OfflineArea {
  id: string;
  projectId: string | null;
  name: string;
  provider: BasemapProvider;
  bounds: { south: number; west: number; north: number; east: number };
  zooms: number[];
  tileCount: number;
  bytes: number;
  createdAt: number;
}

export interface Project {
  id: string;
  owner: string;
  farm: string;
  matricula: string;
  city: string;
  activeZone: ZoneInfo;
  kmlName: string;
  kmlFeatures: GeoFeature[];
  kmlTotals: PolygonMetrics | null;
  croquiPoints: CroquiPoint[];
  trees: TreeRecord[];
  checklist: ChecklistItem[];
  photoIds: string[];
  signatureDataUrl: string;
  createdAt: number;
  updatedAt: number;
}
