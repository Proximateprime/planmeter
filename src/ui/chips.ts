export interface ChipOption {
  id: string;
  label: string;
}

/**
 * Renders an accessible group of checkbox "chips" (mobile-friendly stand-in
 * for a native <select multiple>). Returns the wrapping element; call
 * `getSelected()` any time to read the current checked ids.
 */
export function renderChipGroup(
  groupName: string,
  options: ChipOption[],
  selected: string[],
  onChange: (selected: string[]) => void,
  groupLabel?: string,
): { el: HTMLElement; getSelected: () => string[] } {
  const el = document.createElement('div');
  el.className = 'chip-group';
  el.setAttribute('role', 'group');
  if (groupLabel) el.setAttribute('aria-label', groupLabel);

  options.forEach((opt, index) => {
    // Free-text values (model names) can hold spaces, which ids can't: those get a cleaned
    // id plus their position, so two names that clean up the same stay apart.
    const safe = /^[A-Za-z0-9_-]+$/.test(opt.id) ? opt.id : `${opt.id.replace(/[^A-Za-z0-9_-]/g, '_')}-${index}`;
    const id = `chip-${groupName}-${safe}`;
    const label = document.createElement('label');
    label.className = 'chip';
    label.setAttribute('for', id);
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = id;
    input.value = opt.id;
    input.checked = selected.includes(opt.id);
    input.addEventListener('change', () => {
      onChange(getSelected());
    });
    label.appendChild(input);
    const span = document.createElement('span');
    span.textContent = opt.label;
    label.appendChild(span);
    el.appendChild(label);
  });

  function getSelected(): string[] {
    return Array.from(el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked')).map((i) => i.value);
  }

  return { el, getSelected };
}
