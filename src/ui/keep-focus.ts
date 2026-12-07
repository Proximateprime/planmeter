/**
 * Most pages rebuild their whole section when a filter changes. Without care, the
 * control the person just used is thrown away and focus drops to the top of the
 * page, so a keyboard user has to tab all the way back. This rebuilds, then puts
 * focus back on the matching control in the new markup.
 */
type FocusKey = { id: string } | { cls: string; value: string; plan: string };

function keyFor(el: HTMLElement): FocusKey | null {
  if (el.id) return { id: el.id };
  const cls = el.classList[0] ?? '';
  const value = (el as HTMLInputElement).value ?? '';
  const plan = el.dataset.plan ?? '';
  if (!cls || (!value && !plan)) return null;
  return { cls, value, plan };
}

function find(container: HTMLElement, key: FocusKey): HTMLElement | null {
  if ('id' in key) {
    for (const el of Array.from(container.querySelectorAll<HTMLElement>('[id]'))) if (el.id === key.id) return el;
    return null;
  }
  for (const el of Array.from(container.getElementsByClassName(key.cls)) as HTMLElement[]) {
    if (((el as HTMLInputElement).value ?? '') === key.value && (el.dataset.plan ?? '') === key.plan) return el;
  }
  return null;
}

export function rebuildKeepingFocus(container: HTMLElement, rebuild: () => void): void {
  const active = document.activeElement as HTMLElement | null;
  const key = active && active !== container && container.contains(active) ? keyFor(active) : null;
  rebuild();
  if (!key) return;
  const next = find(container, key);
  if (next && next !== document.activeElement && !(next as HTMLButtonElement).disabled && !next.closest('[hidden]')) {
    next.focus({ preventScroll: true });
  }
}
