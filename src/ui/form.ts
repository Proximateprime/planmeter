import { LIMIT_WINDOWS, PLAN_BY_ID, PLANS, TASK_TYPES } from '../config/plans';
import { insertUsageLog } from '../lib/api';
import {
  isHoneypotTriggered,
  isLocalRateLimited,
  isSubmittedTooFast,
  validateUsageLogDraft,
  type FieldErrors,
  type UsageLogDraft,
} from '../lib/validate';
import { routeHref } from './router';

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
  return PLANS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('');
}

function taskTypeOptionsHtml(): string {
  return TASK_TYPES.map((t) => `<option value="${t.id}">${t.label}</option>`).join('');
}

function limitWindowOptionsHtml(): string {
  return LIMIT_WINDOWS.map((w) => `<option value="${w.id}">${w.label}</option>`).join('');
}

function todayLocalDateString(): string {
  const now = new Date();
  const tzOffsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - tzOffsetMs).toISOString().slice(0, 10);
}

export function renderForm(): HTMLElement {
  const formRenderedAt = Date.now();
  const section = document.createElement('section');
  section.className = 'container';

  section.innerHTML = `
    <div class="card">
      <h2>Log your usage</h2>
      <p class="muted">
        How to measure: open your plan's usage page, note where you're at, do a focused chunk of
        AI-assisted work, then check again right after. Log the delta below &mdash; the
        difference in work produced for the % of limit it consumed.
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
            <input type="number" id="input-priceUsd" name="priceUsd" min="0" max="2000" step="0.01" />
            <p class="hint">Prefilled with the common list price &mdash; confirm against your own billing page.</p>
            <p class="error" id="error-priceUsd" hidden></p>
          </div>

          <div class="field" id="field-taskType">
            <label for="input-taskType">Task type</label>
            <select id="input-taskType" name="taskType">${taskTypeOptionsHtml()}</select>
            <p class="error" id="error-taskType" hidden></p>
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

        <h3>Usage limit</h3>
        <div class="inline-fields">
          <div class="field" id="field-limitPct">
            <label for="input-limitPct">% of limit used</label>
            <input type="number" id="input-limitPct" name="limitPct" min="0.01" max="100" step="0.01" />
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

        <div class="field" id="field-note">
          <label for="input-note">Note (optional)</label>
          <textarea id="input-note" name="note" maxlength="500"></textarea>
          <p class="char-counter" id="note-counter">0 / ${MAX_NOTE_LENGTH}</p>
          <p class="error" id="error-note" hidden></p>
        </div>

        <div class="field visually-hidden" aria-hidden="true">
          <label for="input-website">Website (leave blank)</label>
          <input type="text" id="input-website" name="website" tabindex="-1" autocomplete="off" />
        </div>

        <button type="submit" class="btn primary" id="submit-btn">Submit log</button>
      </form>
    </div>
  `;

  const form = section.querySelector<HTMLFormElement>('#usage-form')!;
  const statusEl = section.querySelector<HTMLElement>('#form-status')!;
  const planSelect = section.querySelector<HTMLSelectElement>('#input-plan')!;
  const planOtherField = section.querySelector<HTMLElement>('#field-planOther')!;
  const planOtherInput = section.querySelector<HTMLInputElement>('#input-planOther')!;
  const priceInput = section.querySelector<HTMLInputElement>('#input-priceUsd')!;
  const noteInput = section.querySelector<HTMLTextAreaElement>('#input-note')!;
  const noteCounter = section.querySelector<HTMLElement>('#note-counter')!;
  const workDateInput = section.querySelector<HTMLInputElement>('#input-workDate')!;
  const honeypotInput = section.querySelector<HTMLInputElement>('#input-website')!;
  const submitBtn = section.querySelector<HTMLButtonElement>('#submit-btn')!;

  workDateInput.value = todayLocalDateString();
  workDateInput.max = todayLocalDateString();

  let priceTouchedByUser = false;
  priceInput.addEventListener('input', () => {
    priceTouchedByUser = true;
  });

  function applyPlanDefaults(): void {
    const info = PLAN_BY_ID[planSelect.value as keyof typeof PLAN_BY_ID];
    planOtherField.hidden = planSelect.value !== 'other';
    if (!priceTouchedByUser) {
      priceInput.value = info?.defaultPriceUsd != null ? String(info.defaultPriceUsd) : '';
    }
  }
  planSelect.addEventListener('change', applyPlanDefaults);
  applyPlanDefaults();

  noteInput.addEventListener('input', () => {
    noteCounter.textContent = `${noteInput.value.length} / ${MAX_NOTE_LENGTH}`;
  });

  function clearErrors(): void {
    for (const el of Array.from(section.querySelectorAll<HTMLElement>('.error'))) {
      el.hidden = true;
      el.textContent = '';
    }
    for (const el of Array.from(section.querySelectorAll<HTMLElement>('.field'))) {
      el.classList.remove('has-error');
    }
  }

  function showErrors(errors: FieldErrors): void {
    for (const [key, message] of Object.entries(errors)) {
      const errorEl = section.querySelector<HTMLElement>(`#error-${key}`);
      const fieldEl = section.querySelector<HTMLElement>(`#field-${key}`);
      if (errorEl && message) {
        errorEl.textContent = message;
        errorEl.hidden = false;
      }
      fieldEl?.classList.add('has-error');
    }
  }

  function setStatus(message: string, kind: 'error' | 'success' | 'info' | '' = ''): void {
    if (!message) {
      statusEl.innerHTML = '';
      return;
    }
    statusEl.innerHTML = `<div class="status-banner ${kind}">${message}</div>`;
  }

  function readDraft(): UsageLogDraft {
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
    };
  }

  function showSuccessState(): void {
    section.querySelector('.card')!.innerHTML = `
      <h2>Logged — thank you</h2>
      <div class="status-banner success">
        Your entry is in. It'll show up in the comparison view right away.
      </div>
      <div class="cta-row" style="margin-top: 1rem; display: flex; gap: 0.75rem; flex-wrap: wrap;">
        <button class="btn primary" id="log-another-btn" type="button">Log another</button>
        <a class="btn" href="${routeHref('compare')}">See the comparison &rarr;</a>
      </div>
    `;
    section.querySelector('#log-another-btn')!.addEventListener('click', () => {
      section.innerHTML = '';
      section.appendChild(renderForm());
    });
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    clearErrors();
    setStatus('');

    const submittedAt = Date.now();
    const honeypotValue = honeypotInput.value;

    // Bots: pretend success, do nothing else.
    if (isHoneypotTriggered(honeypotValue) || isSubmittedTooFast(formRenderedAt, submittedAt)) {
      showSuccessState();
      return;
    }

    if (isLocalRateLimited(readSubmissionTimestamps(), submittedAt)) {
      setStatus(
        "You've logged the maximum of 5 entries per hour from this browser. Please try again later.",
        'info',
      );
      return;
    }

    const result = validateUsageLogDraft(readDraft(), new Date());
    if (!result.valid || !result.value) {
      showErrors(result.errors);
      setStatus('Please fix the highlighted fields.', 'error');
      return;
    }

    submitBtn.disabled = true;
    setStatus('Submitting…', 'info');

    insertUsageLog(result.value)
      .then((res) => {
        submitBtn.disabled = false;
        if (res.ok) {
          recordSubmissionTimestamp(submittedAt);
          showSuccessState();
        } else if (res.rateLimited) {
          setStatus(res.errorMessage ?? 'Rate limited.', 'info');
        } else {
          setStatus(res.errorMessage ?? 'Something went wrong submitting your log. Please try again.', 'error');
        }
      })
      .catch((err) => {
        submitBtn.disabled = false;
        setStatus(err instanceof Error ? err.message : 'Something went wrong submitting your log.', 'error');
      });
  });

  return section;
}
