import type { OfflineBoxController } from "../field/offline-box-downloader.ts";
import type { EarthViewer } from "../map/earth-viewer.ts";
import type { BasemapProvider, CroquiPoint, LatLon, Project, TrackPoint } from "../types/domain.ts";

export interface AppContext {
  viewer: EarthViewer;
  boxCtrl: OfflineBoxController;
  getProject: () => Project;
  getTracks: () => TrackPoint[];
  setTracks: (t: TrackPoint[]) => void;
  getBasemap: () => BasemapProvider;
  closePage: () => void;
  openPage: (name: string) => void;
  requestMapPick: (targetPage: string, text: string, onPicked?: (c: LatLon) => void) => void;
  startOfflineTwoTap: () => void;
  consumePendingCoord: () => LatLon | null;
  getEditingCroqui: () => CroquiPoint | null;
  setEditingCroqui: (pt: CroquiPoint | null) => void;
  onProjectChanged: (proj: Project, fit?: boolean) => Promise<void>;
  isGpsOn: () => boolean;
  toggleGps: () => void;
  isTracking: () => boolean;
  toggleTracking: () => void;
  getHeading: () => number | null;
  setHeading: (deg: number) => void;
  setGpsListener: (fn: ((data?: { lat: number; lon: number; accuracy: number }) => void) | null) => void;
  startStakeout: (label: string, lat: number, lon: number) => void;
}
