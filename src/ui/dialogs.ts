import { epsgForZone } from "../geo/utm-math.ts";
import type { ZonePromptRequest } from "../geo/utm-zone-manager.ts";
import { el } from "./dom.ts";

let lightDismissWired = false;

function ensureLightDismiss(dialog: HTMLDialogElement): void {
  if (lightDismissWired) return;
  lightDismissWired = true;
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const outside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener("pointerdown", (e) => { pressedOutside = outside(e); });
    dialog.addEventListener("pointerup", (e) => {
      if (pressedOutside && outside(e)) dialog.close();
    });
  }
}

export function showToast(message: string, durationMs = 3000): void {
  const host = document.getElementById("toastHost");
  if (!host) return;
  const item = el("div", { className: "toast-item liquid-glass", text: message });
  host.append(item);
  setTimeout(() => item.remove(), durationMs);
}

function openDialog(opts: {
  title: string;
  message: string;
  withInput?: { placeholder?: string; value?: string };
  buttons: Array<{ label: string; value: string; className?: string; autofocus?: boolean }>;
}): Promise<{ value: string; input: string }> {
  const dialog = document.getElementById("appDialog") as HTMLDialogElement;
  const titleEl = document.getElementById("appDialogTitle")!;
  const msgEl = document.getElementById("appDialogMsg")!;
  const inputEl = document.getElementById("appDialogInput") as HTMLInputElement;
  const actionsEl = document.getElementById("appDialogActions")!;

  ensureLightDismiss(dialog);
  titleEl.textContent = opts.title;
  msgEl.textContent = opts.message;

  if (opts.withInput) {
    inputEl.classList.remove("hidden");
    inputEl.placeholder = opts.withInput.placeholder || "";
    inputEl.value = opts.withInput.value || "";
  } else {
    inputEl.classList.add("hidden");
    inputEl.value = "";
  }

  actionsEl.replaceChildren(
    ...opts.buttons.map((b) => {
      const btn = el("button", {
        className: b.className || "btn",
        text: b.label,
        attrs: { type: "button" },
      });
      if (b.autofocus) btn.autofocus = true;
      btn.onclick = () => dialog.close(b.value);
      return btn;
    })
  );

  return new Promise((resolve) => {
    const onClose = () => {
      const value = dialog.returnValue;
      dialog.returnValue = "";
      dialog.removeEventListener("close", onClose);
      resolve({ value, input: inputEl.value });
    };
    dialog.addEventListener("close", onClose);
    dialog.showModal();
  });
}

export async function showAlert(title: string, message: string): Promise<void> {
  await openDialog({
    title,
    message,
    buttons: [{ label: "Entendi", value: "ok", className: "btn btn-primary", autofocus: true }],
  });
}

export async function showConfirm(title: string, message: string, confirmLabel = "Confirmar"): Promise<boolean> {
  const res = await openDialog({
    title,
    message,
    buttons: [
      { label: "Cancelar", value: "cancel", className: "btn", autofocus: true },
      { label: confirmLabel, value: "confirm", className: "btn btn-danger" },
    ],
  });
  return res.value === "confirm";
}

export async function showPrompt(title: string, message: string, defaultValue = "", placeholder = ""): Promise<string | null> {
  const res = await openDialog({
    title,
    message,
    withInput: { value: defaultValue, placeholder },
    buttons: [
      { label: "Salvar", value: "ok", className: "btn btn-primary" },
      { label: "Cancelar", value: "cancel", className: "btn" },
    ],
  });
  return res.value === "ok" ? res.input.trim() : null;
}

export async function showZoneDialog(req: ZonePromptRequest): Promise<number | null> {
  const res = await openDialog({
    title: req.title,
    message: req.message,
    buttons: req.zones.map((z) => ({
      label: `Zona ${z}${req.hemi} (${epsgForZone(z, req.hemi)}) — ${req.counts.get(z) || 0} pts`,
      value: String(z),
      className: z === req.currentZone ? "btn btn-primary" : "btn",
      autofocus: z === req.currentZone,
    })),
  });
  const parsed = Number(res.value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export async function showActionDialog(
  title: string,
  message: string,
  actions: Array<{ label: string; value: string; className?: string }>
): Promise<string> {
  const res = await openDialog({
    title,
    message,
    buttons: [...actions, { label: "Fechar", value: "", className: "btn" }],
  });
  return res.value;
}
