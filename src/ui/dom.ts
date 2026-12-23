export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  opts: { className?: string; text?: string; attrs?: Record<string, string> } = {},
  children: Array<Node | string> = []
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (opts.className) node.className = opts.className;
  if (opts.text !== undefined) node.textContent = opts.text;
  if (opts.attrs) {
    for (const [k, v] of Object.entries(opts.attrs)) node.setAttribute(k, v);
  }
  for (const ch of children) node.append(ch);
  return node;
}

export function runViewTransition(updateDom: () => void, focusTarget?: () => HTMLElement | null): void {
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { finished: Promise<void> };
  };
  if (!doc.startViewTransition) {
    updateDom();
    focusTarget?.()?.focus();
    return;
  }
  const vt = doc.startViewTransition(updateDom);
  vt.finished.finally(() => {
    focusTarget?.()?.focus();
  });
}
