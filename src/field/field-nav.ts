import { calcAzimuthAndDist } from "../geo/utm-math.ts";

let compassActive = false;
let lastBeepTs = 0;
let wakeSentinel: WakeLockSentinel | null = null;
let wakeWanted = false;

export async function requestScreenWakeLock(): Promise<boolean> {
  wakeWanted = true;
  try {
    if ("wakeLock" in navigator && !wakeSentinel) {
      wakeSentinel = await navigator.wakeLock.request("screen");
      wakeSentinel.addEventListener("release", () => { wakeSentinel = null; });
      return true;
    }
  } catch {
    return false;
  }
  return Boolean(wakeSentinel);
}

export async function releaseScreenWakeLock(): Promise<void> {
  wakeWanted = false;
  try {
    await wakeSentinel?.release();
  } catch {
    // Ignore
  }
  wakeSentinel = null;
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && wakeWanted && !wakeSentinel) {
    requestScreenWakeLock();
  }
});

export async function enableCompass(
  onHeading: (deg: number) => void,
  onError?: (msg: string) => void
): Promise<boolean> {
  if (typeof DeviceOrientationEvent === "undefined") {
    onError?.("Sensor de bússola indisponível neste aparelho.");
    return false;
  }
  try {
    const reqPerm = (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission;
    if (typeof reqPerm === "function") {
      const perm = await reqPerm();
      if (perm !== "granted") {
        onError?.("Permissão da bússola negada.");
        return false;
      }
    }
  } catch (err) {
    onError?.((err as Error).message);
    return false;
  }

  if (!compassActive) {
    const handler = (ev: DeviceOrientationEvent) => {
      const wk = (ev as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading;
      let heading: number | null = null;
      if (typeof wk === "number" && Number.isFinite(wk)) heading = wk;
      else if (typeof ev.alpha === "number" && Number.isFinite(ev.alpha)) heading = (360 - ev.alpha) % 360;
      if (heading !== null) onHeading(((heading % 360) + 360) % 360);
    };
    window.addEventListener("deviceorientationabsolute", handler as EventListener, true);
    window.addEventListener("deviceorientation", handler, true);
    compassActive = true;
  }
  return true;
}

export function computeNavigationVector(
  gpsUtm: { easting: number; northing: number } | null,
  targetUtm: { easting: number; northing: number } | null,
  headingDeg: number | null = null
) {
  if (!gpsUtm || !targetUtm) return null;
  const { az, dist } = calcAzimuthAndDist(gpsUtm.easting, gpsUtm.northing, targetUtm.easting, targetUtm.northing);
  const relativeDeg = headingDeg !== null && Number.isFinite(headingDeg) ? (az - headingDeg + 360) % 360 : az;
  return {
    distM: dist,
    targetAzDeg: az,
    relativeDeg,
    dN: targetUtm.northing - gpsUtm.northing,
    dE: targetUtm.easting - gpsUtm.easting,
    precisionMode: dist < 15.0,
    arrived: dist <= 2.0,
  };
}

export function triggerArrivalFeedback(): void {
  const now = Date.now();
  if (now - lastBeepTs < 5000) return;
  lastBeepTs = now;
  try {
    navigator.vibrate?.([120, 60, 120]);
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      setTimeout(() => { osc.stop(); ctx.close(); }, 180);
    }
  } catch {
    // Ignore audio failure
  }
}

export function initSignaturePad(canvas: HTMLCanvasElement | null) {
  if (!canvas) return { clear() {}, hasStroke: () => false, toDataUrl: () => "" };
  const ctx = canvas.getContext("2d")!;
  let drawing = false;
  let hasStroke = false;

  const resize = () => {
    const ratio = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 300;
    const h = canvas.clientHeight || 110;
    if (canvas.width !== Math.round(w * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      ctx.scale(ratio, ratio);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = "#132B43";
    }
  };
  resize();

  const pos = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  canvas.addEventListener("pointerdown", (e) => {
    resize();
    drawing = true;
    hasStroke = true;
    canvas.setPointerCapture(e.pointerId);
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drawing) return;
    const p = pos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  });
  canvas.addEventListener("pointerup", () => { drawing = false; });
  canvas.addEventListener("pointercancel", () => { drawing = false; });

  return {
    clear() { ctx.clearRect(0, 0, canvas.width, canvas.height); hasStroke = false; },
    hasStroke: () => hasStroke,
    toDataUrl: () => (hasStroke ? canvas.toDataURL("image/png") : ""),
  };
}
