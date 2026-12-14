import { calcAzimuthAndDist } from "./utm-math.js";

let compassActive = false;
let lastBeepTs = 0;

export async function enableCompass(onHeading, onError) {
  if (typeof DeviceOrientationEvent === "undefined") {
    onError?.("Sensor de bússola indisponível neste aparelho.");
    return false;
  }
  try {
    if (typeof DeviceOrientationEvent.requestPermission === "function") {
      const perm = await DeviceOrientationEvent.requestPermission();
      if (perm !== "granted") {
        onError?.("Permissão da bússola negada.");
        return false;
      }
    }
  } catch (err) {
    onError?.(err.message);
    return false;
  }

  if (!compassActive) {
    const handler = (ev) => {
      let heading = null;
      if (typeof ev.webkitCompassHeading === "number" && Number.isFinite(ev.webkitCompassHeading)) {
        heading = ev.webkitCompassHeading;
      } else if (typeof ev.alpha === "number" && Number.isFinite(ev.alpha)) {
        heading = (360 - ev.alpha) % 360;
      }
      if (heading !== null) onHeading(((heading % 360) + 360) % 360);
    };
    window.addEventListener("deviceorientationabsolute", handler, true);
    window.addEventListener("deviceorientation", handler, true);
    compassActive = true;
  }
  return true;
}

export function computeNavigationVector(gpsUtm, targetUtm, headingDeg = null) {
  if (!gpsUtm || !targetUtm) return null;
  const { az, dist } = calcAzimuthAndDist(gpsUtm.easting, gpsUtm.northing, targetUtm.easting, targetUtm.northing);
  const relativeDeg = Number.isFinite(headingDeg) ? (az - headingDeg + 360) % 360 : az;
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

export function triggerArrivalFeedback() {
  const now = Date.now();
  if (now - lastBeepTs < 5000) return;
  lastBeepTs = now;
  try {
    if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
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
  } catch {}
}

export function initSignaturePad(canvas) {
  if (!canvas) return { clear() {}, hasStroke: () => false, toDataUrl: () => "" };
  const ctx = canvas.getContext("2d");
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

  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    const s = e.touches?.[0] ?? e;
    return { x: s.clientX - r.left, y: s.clientY - r.top };
  };
  const start = (e) => {
    resize();
    drawing = true;
    hasStroke = true;
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    if (e.cancelable) e.preventDefault();
  };
  const move = (e) => {
    if (!drawing) return;
    const p = pos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    if (e.cancelable) e.preventDefault();
  };
  const end = () => { drawing = false; };

  canvas.addEventListener("mousedown", start);
  canvas.addEventListener("mousemove", move);
  window.addEventListener("mouseup", end);
  canvas.addEventListener("touchstart", start, { passive: false });
  canvas.addEventListener("touchmove", move, { passive: false });
  canvas.addEventListener("touchend", end);

  return {
    clear() { ctx.clearRect(0, 0, canvas.width, canvas.height); hasStroke = false; },
    hasStroke: () => hasStroke,
    toDataUrl: () => (hasStroke ? canvas.toDataURL("image/png") : ""),
  };
}
