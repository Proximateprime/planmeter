import { BUG_TYPES, EFFORT_LEVELS, HARNESSES, LIMIT_WINDOWS, MODEL_SUGGESTIONS, OUTCOMES, PLAN_BY_ID, PLANS, TASK_TYPES, USAGE_METER_TIPS, type PlanId } from '../config/plans';
import { checkAgentEntry, parseAgentEntry, reportFromQuery, type EntryCheck } from '../lib/agent-entry';
import { escapeHtml } from '../lib/safe-dom';
import { friendlySaveError, insertUsageLog } from '../lib/api';
import { addMySession, getMySessions } from '../lib/personal-log';
import {
  isHoneypotTriggered,
  isLocalRateLimited,
  isSubmittedTooFast,
  validateUsageLogDraft,
  type FieldErrors,
  type UsageLogDraft,
} from '../lib/validate';
import { currentRouteQuery, replaceRouteQuery, routeHref } from './router';
import { todayLocalDateString } from '../lib/local-date';

const THROTTLE_STORAGE_KEY = 'planmeter_submission_timestamps_v1';
const MAX_NOTE_LENGTH = 500;

function readSubmissionTimestamps(): number[] {
  try {
    const raw = localStorage.getItem(THROTTLE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((n) => typeof n === 'number') : [];
  } catch {
    return [];
  }
}

function recordSubmissionTimestamp(nowMs: number): void {
  try {
    const existing = readSubmissionTimestamps().filter((t) => t > nowMs - 24 * 60 * 60 * 1000);
    existing.push(nowMs);
    localStorage.setItem(THROTTLE_STORAGE_KEY, JSON.stringify(existing));
  } catch {
    // localStorage unavailable (private mode etc.) — local throttle is best-effort only.
  }
}

function planOptionsHtml(): string {
  return '<option value="">Choose a plan</option>' + PLANS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('');
}

function taskTypeOptionsHtml(): string {
  return '<option value="">Choose a task type</option>' + TASK_TYPES.map((t) => `<option value="${t.id}">${t.label}</option>`).join('');
}

function limitWindowOptionsHtml(): string {
  return '<option value="">Choose a window</option>' + LIMIT_WINDOWS.map((w) => `<option value="${w.id}">${w.label}</option>`).join('');
}

function effortOptionsHtml(): string {
  return EFFORT_LEVELS.map((e) => `<option value="${e.id}">${e.label}</option>`).join('');
}

function harnessOptionsHtml(): string {
  return `<option value="">Not logged</option>${HARNESSES.filter((h) => h.id !== 'other')
    .map((h) => `<option value="${h.id}">${h.label}</option>`)
    .join('')}<option value="other">Other</option>`;
}

/** How long Save waits for the database before handing the button back. */
export const SAVE_GIVE_UP_MS = 45000;

/** One line of instant value after a save: how many sessions like this one fit in the window. */
export function fitSentence(limitPct: number, limitWindow: string): string {
  const windowName = limitWindow === '5h' ? '5-hour window' : limitWindow === 'weekly' ? 'weekly window' : 'monthly window';
  if (!(limitPct > 0)) return '';
  if (limitPct >= 100) return `This session used your whole ${windowName}.`;
  const fit = Math.floor(100 / limitPct);
  if (fit < 2) return `This session used ${limitPct}% of your ${windowName}, so there's room for less than one more like it.`;
  return `This session used ${limitPct}% of your ${windowName}, so about ${fit} sessions like it fit in one ${windowName}.`;
}

export function renderForm(): HTMLElement {
  const formRenderedAt = Date.now();
  const section = document.createElement('section');
  section.className = 'container';

  section.innerHTML = `
    <div class="card paste-box">
      <h1 class="page-title">Log a session</h1>
      <p class="muted">
        Paste the report your agent printed with the
        <a href="${routeHref('skill')}">PlanMeter skill</a>. It starts with
        <code>PLANMETER v1</code>. The form below fills itself in, and the checks show anything to look at
        before you save.
      </p>
      <label for="agent-paste" class="visually-hidden">Agent report</label>
      <textarea id="agent-paste" spellcheck="false" placeholder="PLANMETER v1&#10;plan: claude_max_20x&#10;price_usd: 200&#10;..."></textarea>
      <div class="cta-row">
        <button type="button" class="btn primary" id="agent-paste-btn">Check and fill in</button>
      </div>
      <ul class="check-list" id="agent-checks" aria-live="polite"></ul>
    </div>
    <div class="card">
      <h2>Or fill it in by hand</h2>
      <p class="muted">
        Check your plan's usage page, do one focused piece of work, then check again. Log the
        difference.
      </p>
      <div id="form-status" role="status" aria-live="polite"></div>
      <form id="usage-form" novalidate>
        <div class="field" id="field-plan">
          <label for="input-plan">Plan</label>
          <select id="input-plan" name="plan">${planOptionsHtml()}</select>
          <p class="error" id="error-plan" hidden></p>
        </div>

        <div class="field" id="field-planOther" hidden>
          <label for="input-planOther">Plan name</label>
          <input type="text" id="input-planOther" name="planOther" maxlength="60" placeholder="e.g. Amp, Windsurf, Zed" />
          <p class="error" id="error-planOther" hidden></p>
        </div>

        <div class="inline-fields">
          <div class="field" id="field-priceUsd">
            <label for="input-priceUsd">Price / month (USD)</label>
            <input type="number" id="input-priceUsd" name="priceUsd" min="0" max="2000" step="0.01" aria-describedby="hint-priceUsd" />
            <p class="hint" id="hint-priceUsd">Filled in with the plan's list price. Change it if you pay something different.</p>
            <p class="error" id="error-priceUsd" hidden></p>
          </div>

          <div class="field" id="field-taskType">
            <label for="input-taskType">Task type</label>
            <select id="input-taskType" name="taskType">${taskTypeOptionsHtml()}</select>
            <p class="error" id="error-taskType" hidden></p>
          </div>
        </div>

        <div class="inline-fields">
          <div class="field" id="field-outcome">
            <label for="input-outcome">Did it get done? (optional)</label>
            <select id="input-outcome" name="outcome" aria-describedby="hint-outcome">
              <option value="">Not logged</option>
              ${OUTCOMES.map((o) => `<option value="${o.id}">${o.label}</option>`).join('')}
            </select>
            <p class="hint" id="hint-outcome">Needed, with the model, for the Best model page.</p>
            <p class="error" id="error-outcome" hidden></p>
          </div>
          <div class="field" id="field-bugType" hidden>
            <label for="input-bugType">Kind of bug (optional)</label>
            <select id="input-bugType" name="bugType">
              <option value="">Not logged</option>
              ${BUG_TYPES.map((b) => `<option value="${b.id}">${b.label}</option>`).join('')}
            </select>
            <p class="error" id="error-bugType" hidden></p>
          </div>
        </div>

        <h3>Model &amp; tool</h3>
        <div class="inline-fields">
          <div class="field" id="field-model">
            <label for="input-model">Model (optional)</label>
            <input type="text" id="input-model" name="model" maxlength="60" list="model-suggestions" placeholder="e.g. Sonnet 4.5" aria-describedby="hint-model" />
            <datalist id="model-suggestions">
              ${MODEL_SUGGESTIONS.map((m) => `<option value="${m}"></option>`).join('')}
            </datalist>
            <p class="hint" id="hint-model">Needed, with whether it got done, for the Best model page.</p>
            <p class="error" id="error-model" hidden></p>
          </div>
          <div class="field" id="field-effort">
            <label for="input-effort">Effort level (optional)</label>
            <select id="input-effort" name="effort">
              <option value="">Not logged</option>
              ${effortOptionsHtml()}
            </select>
            <p class="error" id="error-effort" hidden></p>
          </div>
        </div>
        <div class="inline-fields">
          <div class="field" id="field-harness">
            <label for="input-harness">Harness / tool (optional)</label>
            <select id="input-harness" name="harness" aria-describedby="hint-harness">${harnessOptionsHtml()}</select>
            <p class="hint" id="hint-harness">Grok bot, Copilot, T3 Code or another tool? Pick Other and type its name.</p>
            <p class="error" id="error-harness" hidden></p>
          </div>
          <div class="field" id="field-harnessOther" hidden>
            <label for="input-harnessOther">Which tool?</label>
            <input type="text" id="input-harnessOther" name="harnessOther" maxlength="60" placeholder="e.g. Grok bot, T3 Code, Copilot" />
            <p class="error" id="error-harnessOther" hidden></p>
          </div>
          <div class="field" id="field-parallelSessions">
            <label for="input-parallelSessions">Parallel sessions (optional)</label>
            <input type="number" id="input-parallelSessions" name="parallelSessions" min="1" max="20" step="1" placeholder="1" />
            <p class="error" id="error-parallelSessions" hidden></p>
          </div>
        </div>

        <h3>Work measures</h3>
        <p class="hint">Fill in at least one.</p>
        <div class="measures-grid">
          <div class="field" id="field-filesChanged">
            <label for="input-filesChanged">Files changed</label>
            <input type="number" id="input-filesChanged" name="filesChanged" min="0" max="5000" step="1" />
            <p class="error" id="error-filesChanged" hidden></p>
          </div>
          <div class="field" id="field-linesChanged">
            <label for="input-linesChanged">Lines changed</label>
            <input type="number" id="input-linesChanged" name="linesChanged" min="0" max="500000" step="1" />
            <p class="error" id="error-linesChanged" hidden></p>
          </div>
          <div class="field" id="field-agentHours">
            <label for="input-agentHours">Agent hours</label>
            <input type="number" id="input-agentHours" name="agentHours" min="0" max="168" step="0.25" />
            <p class="error" id="error-agentHours" hidden></p>
          </div>
          <div class="field" id="field-prs">
            <label for="input-prs">PRs merged</label>
            <input type="number" id="input-prs" name="prs" min="0" max="200" step="1" />
            <p class="error" id="error-prs" hidden></p>
          </div>
        </div>
        <div class="field" id="field-retriesMinutes">
          <label for="input-retriesMinutes">Retry / fix-up minutes (optional)</label>
          <p class="hint" id="hint-retriesMinutes">Time spent on retries and reviewing output, not counted elsewhere.</p>
          <input type="number" id="input-retriesMinutes" name="retriesMinutes" min="0" max="600" step="1" aria-describedby="hint-retriesMinutes" />
          <p class="error" id="error-retriesMinutes" hidden></p>
        </div>

        <h3>Usage limit</h3>
        <div class="inline-fields">
          <div class="field" id="field-limitPct">
            <label for="input-limitPct">% of limit used</label>
            <p class="hint" id="hint-limitPct">How far this session moved your plan's usage meter. If your plan shows more than one meter, log the one that moved most and pick its window.</p>
            <input type="number" id="input-limitPct" name="limitPct" min="0.01" max="100" step="0.01" inputmode="decimal" aria-describedby="hint-limitPct hint-meter" />
            <p class="hint" id="hint-meter" hidden></p>
            <p class="error" id="error-limitPct" hidden></p>
          </div>
          <div class="field" id="field-limitWindow">
            <label for="input-limitWindow">Limit window</label>
            <select id="input-limitWindow" name="limitWindow">${limitWindowOptionsHtml()}</select>
            <p class="error" id="error-limitWindow" hidden></p>
          </div>
          <div class="field" id="field-workDate">
            <label for="input-workDate">Date</label>
            <input type="date" id="input-workDate" name="workDate" />
            <p class="error" id="error-workDate" hidden></p>
          </div>
        </div>

        <fieldset class="field" id="field-limitOutcome">
          <legend>How long did the limit last? (optional)</legend>
          <div class="radio-row">
            <label><input type="radio" name="limitOutcome" value="hit" /> I hit the limit after&hellip;</label>
            <label><input type="radio" name="limitOutcome" value="not_hit" /> I didn't hit the limit</label>
            <label><input type="radio" name="limitOutcome" value="" checked /> Skip this</label>
          </div>
          <p class="error" id="error-limitOutcome" hidden></p>
        </fieldset>
        <div class="inline-fields" id="field-timeToLimit" hidden>
          <div class="field" id="field-timeToLimitValue">
            <label for="input-timeToLimitValue">Amount</label>
            <input type="number" id="input-timeToLimitValue" name="timeToLimitValue" min="0" step="0.5" />
            <p class="error" id="error-timeToLimitValue" hidden></p>
          </div>
          <div class="field" id="field-timeToLimitUnit">
            <label for="input-timeToLimitUnit">Unit</label>
            <select id="input-timeToLimitUnit" name="timeToLimitUnit">
              <option value="hours">Hours</option>
              <option value="days">Days</option>
            </select>
          </div>
        </div>

        <div class="field" id="field-note">
          <label for="input-note">Note (optional)</label>
          <textarea id="input-note" name="note" maxlength="500"></textarea>
          <p class="char-counter" id="note-counter">0 / ${MAX_NOTE_LENGTH}</p>
          <p class="error" id="error-note" hidden></p>
        </div>

        <div class="field visually-hidden" aria-hidden="true">
          <label for="input-website">Website (leave blank)</label>
          <input type="text" id="input-website" tabindex="-1" autocomplete="off" />
        </div>

        <div id="save-status" role="status" aria-live="polite"></div>
        <button type="submit" class="btn primary" id="submit-btn">Save session</button>
      </form>
    </div>
  `;

  const form = section.querySelector<HTMLFormElement>('#usage-form')!;
  const statusEl = section.querySelector<HTMLElement>('#form-status')!;
  // Messages after pressing Save go beside the button, where the person is looking.
  const saveStatusEl = section.querySelector<HTMLElement>('#save-status')!;
  let attempt = 0;
  const planSelect = section.querySelector<HTMLSelectElement>('#input-plan')!;
  const planOtherField = section.querySelector<HTMLElement>('#field-planOther')!;
  const planOtherInput = section.querySelector<HTMLInputElement>('#input-planOther')!;
  const priceInput = section.querySelector<HTMLInputElement>('#input-priceUsd')!;
  const noteInput = section.querySelector<HTMLTextAreaElement>('#input-note')!;
  const noteCounter = section.querySelector<HTMLElement>('#note-counter')!;
  const workDateInput = section.querySelector<HTMLInputElement>('#input-workDate')!;
  const honeypotInput = section.querySelector<HTMLInputElement>('#input-website')!;
  const submitBtn = section.querySelector<HTMLButtonElement>('#submit-btn')!;
  const harnessSelect = section.querySelector<HTMLSelectElement>('#input-harness')!;
  const harnessOtherField = section.querySelector<HTMLElement>('#field-harnessOther')!;
  const limitOutcomeRadios = Array.from(section.querySelectorAll<HTMLInputElement>('input[name="limitOutcome"]'));
  const timeToLimitField = section.querySelector<HTMLElement>('#field-timeToLimit')!;

  let defaultWorkDate = todayLocalDateString();
  workDateInput.value = defaultWorkDate;
  workDateInput.max = defaultWorkDate;

  // Start from the plan, task type, window, model and tool of the last session saved in this
  // browser, so a regular logger only fills in the numbers. A first visit starts blank, so
  // nobody saves "Claude Pro" by accident.
  const last = getMySessions()[0]?.entry;
  if (last) {
    planSelect.value = last.plan ?? '';
    if (last.plan === 'other') planOtherInput.value = last.plan_other ?? '';
    (section.querySelector<HTMLSelectElement>('#input-taskType')!).value = last.task_type ?? '';
    (section.querySelector<HTMLSelectElement>('#input-limitWindow')!).value = last.limit_window ?? '';
    (section.querySelector<HTMLInputElement>('#input-model')!).value = last.model ?? '';
    (section.querySelector<HTMLSelectElement>('#input-effort')!).value = last.effort ?? '';
    harnessSelect.value = last.harness ?? '';
    harnessOtherField.hidden = harnessSelect.value !== 'other';
    (section.querySelector<HTMLInputElement>('#input-harnessOther')!).value = last.harness_other ?? '';
  }

  let priceTouchedByUser = false;
  priceInput.addEventListener('input', () => {
    priceTouchedByUser = true;
  });

  const priceHint = form.querySelector<HTMLElement>('#hint-priceUsd')!;
  const meterHint = form.querySelector<HTMLElement>('#hint-meter')!;
  function applyPlanDefaults(): void {
    const info = PLAN_BY_ID[planSelect.value as keyof typeof PLAN_BY_ID];
    planOtherField.hidden = planSelect.value !== 'other';
    if (!priceTouchedByUser) {
      priceInput.value = info?.defaultPriceUsd != null ? String(info.defaultPriceUsd) : '';
    }
    const tip = USAGE_METER_TIPS[planSelect.value as PlanId];
    meterHint.textContent = tip ?? '';
    meterHint.hidden = !tip;
    priceHint.textContent =
      !info || info.defaultPriceUsd != null
        ? "Filled in with the plan's list price. Change it if you pay something different."
        : 'No list price for this plan. Enter what you pay each month.';
  }
  planSelect.addEventListener('change', applyPlanDefaults);
  applyPlanDefaults();
  if (last && last.plan === planSelect.value && last.price_usd != null) {
    priceInput.value = String(last.price_usd);
  }

  harnessSelect.addEventListener('change', () => {
    harnessOtherField.hidden = harnessSelect.value !== 'other';
  });

  const taskTypeSelect = section.querySelector<HTMLSelectElement>('#input-taskType')!;
  const bugTypeField = section.querySelector<HTMLElement>('#field-bugType')!;
  const syncBugType = () => {
    bugTypeField.hidden = taskTypeSelect.value !== 'bugfix';
  };
  taskTypeSelect.addEventListener('change', syncBugType);
  syncBugType();

  // Agent report: parse, fill the form, and show the checks.
  const pasteInput = section.querySelector<HTMLTextAreaElement>('#agent-paste')!;
  const checksList = section.querySelector<HTMLElement>('#agent-checks')!;
  function showChecks(checks: EntryCheck[]): void {
    checksList.innerHTML = checks
      .map((c) => `<li class="${c.level}"><span class="visually-hidden">${c.level}: </span>${escapeHtml(c.message)}</li>`)
      .join('');
  }
  function setValue(selector: string, value: string): void {
    const input = section.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(selector);
    if (input) input.value = value;
  }
  function fillFromReport(): void {
    const parsed = parseAgentEntry(pasteInput.value, todayLocalDateString());
    showChecks(checkAgentEntry(parsed, new Date()));
    if (!parsed.found) return;
    // Red marks and Save messages from earlier belong to the old values, not the ones about to be filled in.
    clearErrors();
    setSaveStatus('');
    const d = parsed.draft;
    planSelect.value = d.plan;
    planOtherInput.value = d.planOther;
    applyPlanDefaults();
    if (d.priceUsd !== '' && parsed.keys.includes('price_usd')) {
      priceInput.value = d.priceUsd;
      priceTouchedByUser = true;
    } else {
      // No price in the report: fall back to the plan's list price, not an earlier paste's.
      priceTouchedByUser = false;
      applyPlanDefaults();
    }
    taskTypeSelect.value = d.taskType;
    syncBugType();
    setValue('#input-outcome', d.outcome ?? '');
    setValue('#input-bugType', d.bugType ?? '');
    setValue('#input-model', d.model);
    setValue('#input-effort', d.effort);
    harnessSelect.value = d.harness;
    harnessOtherField.hidden = harnessSelect.value !== 'other';
    setValue('#input-harnessOther', d.harnessOther);
    setValue('#input-parallelSessions', d.parallelSessions);
    setValue('#input-filesChanged', d.filesChanged);
    setValue('#input-linesChanged', d.linesChanged);
    setValue('#input-agentHours', d.agentHours);
    setValue('#input-prs', d.prs);
    setValue('#input-retriesMinutes', d.retriesMinutes);
    setValue('#input-limitPct', d.limitPct);
    setValue('#input-limitWindow', d.limitWindow);
    if (d.workDate) workDateInput.value = d.workDate;
    for (const radio of limitOutcomeRadios) radio.checked = radio.value === d.limitOutcome;
    timeToLimitField.hidden = d.limitOutcome !== 'hit';
    setValue('#input-timeToLimitValue', d.timeToLimitValue);
    setValue('#input-timeToLimitUnit', 'hours');
    noteInput.value = d.note.slice(0, MAX_NOTE_LENGTH);
    noteCounter.textContent = `${noteInput.value.length} / ${MAX_NOTE_LENGTH}`;
    // A value the menus don't list leaves that menu blank; say so instead of dropping it quietly.
    const menus: [string, string, string][] = [
      ['#input-taskType', d.taskType, 'task type'],
      ['#input-limitWindow', d.limitWindow, 'limit window'],
      ['#input-outcome', d.outcome ?? '', 'outcome'],
      ['#input-effort', d.effort, 'effort'],
      ['#input-harness', d.harness, 'harness'],
    ];
    if (taskTypeSelect.value === 'bugfix') menus.push(['#input-bugType', d.bugType ?? '', 'kind of bug']);
    const cleared = menus
      .filter(([sel, value]) => value !== '' && section.querySelector<HTMLSelectElement>(sel)!.value !== value)
      .map(([, value, name]) => `${name} "${value}"`);
    // A number box can't hold text like "about 2 hours", so the browser leaves it empty.
    const numbers: [string, string, string][] = [
      ['#input-filesChanged', d.filesChanged, 'files changed'],
      ['#input-linesChanged', d.linesChanged, 'lines changed'],
      ['#input-agentHours', d.agentHours, 'agent hours'],
      ['#input-prs', d.prs, 'PRs'],
      ['#input-retriesMinutes', d.retriesMinutes, 'retry minutes'],
      ['#input-parallelSessions', d.parallelSessions, 'parallel sessions'],
      ['#input-limitPct', d.limitPct, '% of limit'],
      ['#input-priceUsd', d.priceUsd, 'price'],
      ['#input-timeToLimitValue', d.timeToLimitValue, 'time to the limit'],
    ];
    const blankedNumbers = numbers
      .filter(([sel, value]) => value.trim() !== '' && section.querySelector<HTMLInputElement>(sel)!.value === '')
      .map(([, value, name]) => `${name} "${value}"`);
    if (cleared.length > 0 || blankedNumbers.length > 0) {
      const parts: string[] = [];
      if (cleared.length > 0) parts.push(`these weren't options, so they're blank: ${cleared.join(', ')}`);
      if (blankedNumbers.length > 0) parts.push(`these weren't plain numbers, so they're blank: ${blankedNumbers.join(', ')}`);
      setStatus(`Filled in, but ${parts.join('; and ')}. Fill them in on the form, then press Save session.`, 'error');
    } else {
      // Run the Save checks now, so a missing price or date shows on the form straight away
      // instead of after the person presses Save.
      const errors = validateUsageLogDraft(readDraft(), new Date()).errors;
      const n = Object.keys(errors).length;
      if (n > 0) {
        showErrors(errors, false); // focus goes to the summary below, not jumping down and back
        setStatus(`Filled in, but ${n === 1 ? '1 field needs' : `${n} fields need`} fixing before you can save. ${n === 1 ? "It's" : "They're"} marked in red below.`, 'error');
      } else {
        setStatus("Filled in from your agent's report. Look it over, then press Save session.", 'info');
      }
    }
    // Bring the result into view and move focus there too, so Tab carries on into the
    // filled form rather than jumping back up to the paste box.
    statusEl.setAttribute('tabindex', '-1');
    statusEl.scrollIntoView({ behavior: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    statusEl.focus({ preventScroll: true });
  }
  section.querySelector('#agent-paste-btn')!.addEventListener('click', fillFromReport);
  // Pasting a report fills the form straight away; the button stays for typed or edited text.
  pasteInput.addEventListener('paste', () => {
    setTimeout(() => {
      if (parseAgentEntry(pasteInput.value, todayLocalDateString()).found) fillFromReport();
    }, 0);
  });

  // A report sent as a link (the skill can print one) fills the form as if pasted. The
  // link is then taken out of the address bar, so a reload doesn't undo the person's edits.
  const fromLink = reportFromQuery(currentRouteQuery());
  if (fromLink) {
    pasteInput.value = fromLink;
    setTimeout(() => {
      fillFromReport();
      replaceRouteQuery(new URLSearchParams(), 'log');
    }, 0);
  }

  for (const radio of limitOutcomeRadios) {
    radio.addEventListener('change', () => {
      timeToLimitField.hidden = radio.value !== 'hit' || !radio.checked;
      if (radio.checked && radio.value === 'hit') timeToLimitField.hidden = false;
    });
  }

  noteInput.addEventListener('input', () => {
    noteCounter.textContent = `${noteInput.value.length} / ${MAX_NOTE_LENGTH}`;
  });

  function clearErrors(): void {
    for (const el of Array.from(section.querySelectorAll<HTMLElement>('p.error'))) {
      el.hidden = true;
      el.textContent = '';
    }
    for (const el of Array.from(section.querySelectorAll<HTMLElement>('.field'))) {
      el.classList.remove('has-error');
    }
    for (const el of Array.from(section.querySelectorAll<HTMLElement>('[aria-invalid]'))) {
      el.removeAttribute('aria-invalid');
      // Put back the field's own hint, if it has one, in place of the error.
      const base = el.dataset.describedby;
      if (base) el.setAttribute('aria-describedby', base);
      else el.removeAttribute('aria-describedby');
    }
  }

  /** The inputs a field's error belongs to (the radios, for the limit question). */
  function inputsFor(key: string): HTMLElement[] {
    const input = section.querySelector<HTMLElement>(`#input-${key}`);
    if (input) return [input];
    return Array.from(section.querySelectorAll<HTMLElement>(`#field-${key} input`));
  }

  function showErrors(errors: FieldErrors, focusFirst = true): void {
    for (const [key, message] of Object.entries(errors)) {
      const errorEl = section.querySelector<HTMLElement>(`#error-${key}`);
      const fieldEl = section.querySelector<HTMLElement>(`#field-${key}`);
      if (errorEl && message) {
        errorEl.textContent = message;
        errorEl.hidden = false;
      }
      fieldEl?.classList.add('has-error');
      for (const input of inputsFor(key)) {
        input.setAttribute('aria-invalid', 'true');
        if (errorEl && message) {
          // Keep the hint alongside the error, so the explanation isn't lost.
          const base = input.dataset.describedby ?? input.getAttribute('aria-describedby') ?? '';
          if (base && !base.split(' ').includes(errorEl.id)) input.dataset.describedby = base;
          input.setAttribute('aria-describedby', [input.dataset.describedby, errorEl.id].filter(Boolean).join(' '));
        }
      }
    }
    if (!focusFirst) return;
    // Take the user to the first problem, in page order.
    const first = Array.from(section.querySelectorAll<HTMLElement>('[aria-invalid="true"]')).find(
      (el) => !el.closest('[hidden]'),
    );
    first?.focus();
  }

  function setStatus(message: string, kind: 'error' | 'success' | 'info' | '' = '', target: HTMLElement = statusEl): void {
    if (!message) {
      target.innerHTML = '';
      return;
    }
    // textContent, not innerHTML: server error text must never be read as markup.
    const banner = document.createElement('div');
    banner.className = `status-banner ${kind}`;
    banner.textContent = message;
    target.innerHTML = '';
    target.appendChild(banner);
  }

  function setSaveStatus(message: string, kind: 'error' | 'success' | 'info' | '' = '', scroll = true): void {
    setStatus(message, kind, saveStatusEl);
    if (message && scroll) saveStatusEl.scrollIntoView?.({ block: 'nearest' });
  }

  function readDraft(): UsageLogDraft {
    const checkedOutcome = limitOutcomeRadios.find((r) => r.checked);
    return {
      plan: planSelect.value,
      planOther: planOtherInput.value,
      priceUsd: priceInput.value,
      taskType: (section.querySelector<HTMLSelectElement>('#input-taskType')!).value,
      filesChanged: (section.querySelector<HTMLInputElement>('#input-filesChanged')!).value,
      agentHours: (section.querySelector<HTMLInputElement>('#input-agentHours')!).value,
      prs: (section.querySelector<HTMLInputElement>('#input-prs')!).value,
      linesChanged: (section.querySelector<HTMLInputElement>('#input-linesChanged')!).value,
      limitWindow: (section.querySelector<HTMLSelectElement>('#input-limitWindow')!).value,
      limitPct: (section.querySelector<HTMLInputElement>('#input-limitPct')!).value,
      workDate: workDateInput.value,
      note: noteInput.value,
      model: (section.querySelector<HTMLInputElement>('#input-model')!).value,
      effort: (section.querySelector<HTMLSelectElement>('#input-effort')!).value,
      harness: harnessSelect.value,
      harnessOther: (section.querySelector<HTMLInputElement>('#input-harnessOther')!).value,
      parallelSessions: (section.querySelector<HTMLInputElement>('#input-parallelSessions')!).value,
      limitOutcome: (checkedOutcome?.value as 'hit' | 'not_hit' | undefined) ?? '',
      timeToLimitValue: (section.querySelector<HTMLInputElement>('#input-timeToLimitValue')!).value,
      timeToLimitUnit: (section.querySelector<HTMLSelectElement>('#input-timeToLimitUnit')!).value as 'hours' | 'days',
      retriesMinutes: (section.querySelector<HTMLInputElement>('#input-retriesMinutes')!).value,
      outcome: (section.querySelector<HTMLSelectElement>('#input-outcome')!).value,
      bugType: taskTypeSelect.value === 'bugfix' ? (section.querySelector<HTMLSelectElement>('#input-bugType')!).value : '',
    };
  }

  function showSuccessState(keptHere: boolean, saved?: { limit_pct: number; limit_window: string }): void {
    section.innerHTML = `<div class="card"></div>`;
    section.querySelector('.card')!.innerHTML = `
      <h1 class="page-title" tabindex="-1">Saved</h1>
      <div class="status-banner success">
        ${keptHere
          ? 'Your session is in. It shows up in the comparison right away, and on My usage in this browser.'
          : 'Your session is in, and it shows up in the comparison. This browser wouldn\'t store a copy (its storage is full or turned off), so it won\'t be on My usage.'}
      </div>
      ${saved ? `<p class="saved-fit">${escapeHtml(fitSentence(saved.limit_pct, saved.limit_window))}</p>` : ''}
      <div class="cta-row" style="margin-top: 1rem; display: flex; gap: 0.75rem; flex-wrap: wrap;">
        <button class="btn primary" id="log-another-btn" type="button">Log another</button>
        <a class="btn" href="${routeHref('mine')}">See my usage</a>
        <a class="btn" href="${routeHref('compare')}">See the comparison &rarr;</a>
      </div>
    `;
    section.querySelector('#log-another-btn')!.addEventListener('click', () => {
      const next = renderForm();
      section.replaceWith(next);
      window.scrollTo({ top: 0 });
      next.querySelector<HTMLElement>('#agent-paste')?.focus({ preventScroll: true });
    });
    // The form just vanished; tell screen readers and keyboards where they are now.
    section.querySelector<HTMLElement>('h1')?.focus();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    // A tab left open past midnight: move the untouched default date on to today.
    const today = todayLocalDateString();
    if (today !== defaultWorkDate) {
      if (workDateInput.value === defaultWorkDate) workDateInput.value = today;
      workDateInput.max = today;
      defaultWorkDate = today;
    }
    clearErrors();
    setStatus('');
    setSaveStatus('');

    const submittedAt = Date.now();
    const honeypotValue = honeypotInput.value;

    // Bots: pretend success, do nothing else.
    if (isHoneypotTriggered(honeypotValue)) {
      showSuccessState(true);
      return;
    }

    if (isLocalRateLimited(readSubmissionTimestamps(), submittedAt)) {
      setSaveStatus(
        "You've logged the maximum of 5 entries per hour from this browser. Please try again later.",
        'info',
      );
      return;
    }

    const result = validateUsageLogDraft(readDraft(), new Date());
    if (!result.valid || !result.value) {
      showErrors(result.errors);
      setStatus('Please fix the highlighted fields.', 'error', saveStatusEl); // no scroll: focus is on the first problem
      return;
    }

    // Checked after the fields, so missing details are marked first. A person who
    // pastes a report and presses Save straight away can beat the 3-second bot check.
    // Faking success there would drop their session without a word, so say so and
    // let them press Save again.
    if (isSubmittedTooFast(formRenderedAt, submittedAt)) {
      setSaveStatus('That was quick. Check the details, then press Save again.', 'info');
      return;
    }

    // Each press is one attempt. A late answer to an attempt that already gave up must not
    // unlock Save or overwrite the message while a newer attempt is still running.
    const mine = ++attempt;
    submitBtn.disabled = true;
    setSaveStatus('Saving…', 'info');
    // Say so when the database is slow, rather than leaving "Saving…" up with no word. Save stays
    // off until it answers, because pressing it again could save the session twice.
    const slowTimer = setTimeout(() => {
      // No scroll: they may have scrolled up to check something while waiting.
      if (mine === attempt) setSaveStatus('Still saving. The database is slow to answer; this page will update when it does.', 'info', false);
    }, 15000);
    // On a dropped connection the request can hang for good. Give Save back after a while,
    // with a warning, rather than leaving the person stuck with a reload as the only way out.
    const giveUpTimer = setTimeout(() => {
      if (mine !== attempt) return;
      submitBtn.disabled = false;
      setSaveStatus(
        "Couldn't confirm the save: no answer from the database. Check the Compare page for your session before pressing Save again, so it isn't logged twice.",
        'error',
      );
    }, SAVE_GIVE_UP_MS);

    insertUsageLog(result.value)
      .finally(() => {
        clearTimeout(slowTimer);
        clearTimeout(giveUpTimer);
      })
      .then((res) => {
        if (res.ok) {
          // A late success still counts, even from an attempt that gave up: that row was saved.
          recordSubmissionTimestamp(submittedAt);
          const keptHere = result.value ? addMySession(res.id ?? `local-${submittedAt}`, result.value, submittedAt) : false;
          showSuccessState(keptHere, result.value ?? undefined);
          return;
        }
        if (mine !== attempt) return;
        submitBtn.disabled = false;
        if (res.rateLimited) {
          setSaveStatus(res.errorMessage ?? 'Rate limited.', 'info');
        } else {
          setSaveStatus(res.errorMessage ?? 'Something went wrong saving your session. Please try again.', 'error');
        }
      })
      .catch((err) => {
        if (mine !== attempt) return;
        submitBtn.disabled = false;
        setSaveStatus(friendlySaveError(err instanceof Error ? err.message : String(err)), 'error');
      });
  });

  return section;
}
