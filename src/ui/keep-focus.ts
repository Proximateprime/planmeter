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

const FOCUSABLE = 'button, a[href], input, select, textarea';

function usable(el: HTMLElement): boolean {
  return !(el as HTMLButtonElement).disabled && !el.closest('[hidden]');
}

/** Rows that scroll sideways (chip rows on phones, wide tables, charts). */
const SIDE_SCROLLERS = '.chip-group, .table-scroll, .chart';

/** Each sideways scroller with a key that survives a rebuild: its label or id, else its kind and place. */
function scrollerKeys(container: HTMLElement): [string, HTMLElement][] {
  const seen = new Map<string, number>();
  return Array.from(container.querySelectorAll<HTMLElement>(SIDE_SCROLLERS)).map((el) => {
    const name = el.getAttribute('aria-label') || el.id || el.closest<HTMLElement>('[id]')?.id || '';
    const base = `${el.classList[0] ?? ''}|${name}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return [`${base}|${n}`, el];
  });
}

export function rebuildKeepingFocus(container: HTMLElement, rebuild: () => void): void {
  const active = document.activeElement as HTMLElement | null;
  const hadFocus = !!active && active !== container && container.contains(active);
  const key = hadFocus ? keyFor(active!) : null;
  // A rebuild resets every sideways scroll to the start, so a chip someone just
  // tapped near the end of its row would slide out of sight. Put them back, matching
  // each row by its name rather than its position, since rows come and go.
  const scrolled = new Map<string, number>();
  for (const [k, el] of scrollerKeys(container)) if (el.scrollLeft > 0) scrolled.set(k, el.scrollLeft);
  rebuild();
  if (scrolled.size > 0) {
    for (const [k, el] of scrollerKeys(container)) {
      const left = scrolled.get(k);
      if (left !== undefined) el.scrollLeft = left;
    }
  }
  if (!hadFocus) return;
  const now = document.activeElement as HTMLElement | null;
  if (now && now !== container && container.contains(now)) return; // focus survived the rebuild
  const next = key ? find(container, key) : null;
  if (next && usable(next)) {
    next.focus({ preventScroll: true });
    // Only nudges a scroller (or the page) when the control is out of sight.
    next.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    return;
  }
  // The control is gone or now disabled (Next on the last page, a Retry that started
  // loading): use a control beside it, or else the section's heading, so focus doesn't
  // fall back to the top of the page.
  const sibling = next?.parentElement
    ? Array.from(next.parentElement.querySelectorAll<HTMLElement>(FOCUSABLE)).find((el) => el !== next && usable(el))
    : undefined;
  const target = sibling ?? container.querySelector<HTMLElement>('h1, h2, h3');
  if (!target) return;
  if (!target.matches(FOCUSABLE) && !target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
}
