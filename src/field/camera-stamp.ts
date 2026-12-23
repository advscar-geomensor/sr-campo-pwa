import { formatDms } from "../geo/utm-math.ts";
import { getActiveZone, projectPoint } from "../geo/utm-zone-manager.ts";
import type { MediaAsset } from "../types/domain.ts";

export interface StampOptions {
  projectId: string;
  label?: string;
  lat?: number;
  lon?: number;
  accuracy?: number;
  heading?: number;
  timestamp?: string;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = (err) => { URL.revokeObjectURL(url); reject(err); };
    img.src = url;
  });
}

function drawTechnicalStamp(ctx: CanvasRenderingContext2D, w: number, h: number, opts: StampOptions): void {
  const barH = Math.max(84, Math.round(h * 0.13));
  const y0 = h - barH;
  const padX = Math.max(14, Math.round(w * 0.018));

  ctx.save();
  ctx.fillStyle = "rgba(19, 43, 67, 0.88)";
  ctx.fillRect(0, y0, w, barH);

  const stripeH = 4;
  ctx.fillStyle = "#132B43"; ctx.fillRect(0, y0, w * 0.45, stripeH);
  ctx.fillStyle = "#466B44"; ctx.fillRect(w * 0.45, y0, w * 0.30, stripeH);
  ctx.fillStyle = "#E87A24"; ctx.fillRect(w * 0.75, y0, w * 0.25, stripeH);

  const fTitle = Math.max(13, Math.round(barH * 0.20));
  const fLine = Math.max(11, Math.round(barH * 0.16));

  ctx.fillStyle = "#F28E3D";
  ctx.font = `700 ${fTitle}px Montserrat, sans-serif`;
  ctx.fillText(`SAMUEL REIS • ${opts.label || "REGISTRO DE CAMPO"}`, padX, y0 + stripeH + fTitle + 4);

  const nowStr = opts.timestamp || new Date().toLocaleString("pt-BR");
  ctx.textAlign = "right";
  ctx.fillStyle = "#F7F6F2";
  ctx.font = `500 ${fLine}px "JetBrains Mono", monospace`;
  ctx.fillText(`${nowStr} | CFT-MG: 09848242600 | OMOM`, w - padX, y0 + stripeH + fTitle + 4);

  ctx.textAlign = "left";
  ctx.fillStyle = "#FFFFFF";
  const zInfo = getActiveZone();
  let coordText = `SIRGAS 2000 (${zInfo.epsg}): Sem coordenada GPS`;
  if (Number.isFinite(opts.lat) && Number.isFinite(opts.lon)) {
    const utm = projectPoint(opts.lat!, opts.lon!);
    coordText = `${formatDms(opts.lat!, true)} ${formatDms(opts.lon!, false)} | UTM ${utm.zone}${utm.hemi} E:${utm.easting.toFixed(2)} N:${utm.northing.toFixed(2)}`;
  }
  ctx.fillText(coordText, padX, y0 + stripeH + fTitle + fLine + 12);

  ctx.fillStyle = "#CBD5E1";
  const meta: string[] = [];
  if (Number.isFinite(opts.accuracy)) meta.push(`GPS ±${opts.accuracy!.toFixed(1)} m`);
  if (Number.isFinite(opts.heading)) meta.push(`Azimute: ${Math.round(opts.heading!)}°`);
  meta.push(zInfo.extrapolated ? `${zInfo.epsg} (Extrapolado)` : zInfo.epsg);
  ctx.fillText(meta.join("  •  "), padX, y0 + stripeH + fTitle + fLine * 2 + 19);
  ctx.restore();
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((res, rej) => {
    canvas.toBlob((b) => (b ? res(b) : rej(new Error("Falha ao gerar imagem."))), "image/jpeg", quality);
  });
}

export async function processFieldPhoto(file: File, options: StampOptions): Promise<MediaAsset> {
  const img = await loadImage(file);
  const maxDim = 1600;
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  if (w > maxDim || h > maxDim) {
    const scale = Math.min(maxDim / w, maxDim / h);
    w = Math.round(w * scale);
    h = Math.round(h * scale);
  }

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, w, h);
  drawTechnicalStamp(ctx, w, h, options);
  const blob = await canvasToBlob(canvas, 0.88);

  const thumbMax = 320;
  const tScale = Math.min(1, thumbMax / Math.max(w, h));
  const tCanvas = document.createElement("canvas");
  tCanvas.width = Math.max(1, Math.round(w * tScale));
  tCanvas.height = Math.max(1, Math.round(h * tScale));
  tCanvas.getContext("2d")!.drawImage(canvas, 0, 0, tCanvas.width, tCanvas.height);
  const thumbBlob = await canvasToBlob(tCanvas, 0.72);

  const now = Date.now();
  return {
    id: `med-${now}-${Math.random().toString(36).slice(2, 7)}`,
    projectId: options.projectId,
    blob,
    thumbBlob,
    name: `SR_${now}.jpg`,
    label: options.label || "REGISTRO DE CAMPO",
    lat: options.lat,
    lon: options.lon,
    accuracy: options.accuracy,
    heading: options.heading,
    createdAt: now,
  };
}
