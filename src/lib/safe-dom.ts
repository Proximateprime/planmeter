/**
 * Escapes text for safe inclusion in HTML markup strings. User-submitted
 * text (notes, "other" plan names) must always go through this — or better,
 * be set via `el.textContent` — never concatenated raw into innerHTML.
 */
export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Creates a text node — the safe way to inject untrusted strings into the DOM. */
export function textNode(raw: string): Text {
  return document.createTextNode(raw);
}

/** Builds a DOM element with attributes and children, never via innerHTML. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | undefined> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined) continue;
    if (key === 'class') node.className = value;
    else node.setAttribute(key, value);
  }
  for (const child of children) {
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}
