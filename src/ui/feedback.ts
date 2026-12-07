import { insertFeedback } from '../lib/api';
import { isFeedbackHoneypotTriggered, validateFeedbackDraft, type FeedbackFieldErrors } from '../lib/feedback-validate';

const MAX_MESSAGE_LENGTH = 2000;

let dialogEl: HTMLDialogElement | null = null;

function buildDialog(): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  dialog.className = 'feedback-dialog';
  dialog.setAttribute('aria-label', 'What else do you need?');
  dialog.innerHTML = `
    <form method="dialog" class="feedback-form" novalidate>
      <div class="feedback-header">
        <h2>What else do you need?</h2>
        <button type="button" class="icon-btn" id="feedback-close" aria-label="Close">&times;</button>
      </div>
      <div id="feedback-status" role="status" aria-live="polite"></div>
      <div class="field" id="feedback-field-message">
        <label for="feedback-message">Message</label>
        <textarea id="feedback-message" maxlength="${MAX_MESSAGE_LENGTH}" required></textarea>
        <p class="char-counter" id="feedback-counter">0 / ${MAX_MESSAGE_LENGTH}</p>
        <p class="error" id="feedback-error-message" hidden></p>
      </div>
      <div class="field" id="feedback-field-name">
        <label for="feedback-name">Name (optional)</label>
        <input type="text" id="feedback-name" maxlength="100" />
        <p class="error" id="feedback-error-name" hidden></p>
      </div>
      <div class="field" id="feedback-field-email">
        <label for="feedback-email">Email, if you want a reply (optional)</label>
        <input type="email" id="feedback-email" maxlength="254" />
        <p class="error" id="feedback-error-email" hidden></p>
      </div>
      <div class="field visually-hidden" aria-hidden="true">
        <label for="feedback-website">Website (leave blank)</label>
        <input type="text" id="feedback-website" tabindex="-1" autocomplete="off" />
      </div>
      <div class="cta-row">
        <button type="submit" class="btn primary" id="feedback-submit">Send</button>
      </div>
    </form>
  `;
  document.body.appendChild(dialog);

  const form = dialog.querySelector<HTMLFormElement>('.feedback-form')!;
  const statusEl = dialog.querySelector<HTMLElement>('#feedback-status')!;
  const messageInput = dialog.querySelector<HTMLTextAreaElement>('#feedback-message')!;
  const nameInput = dialog.querySelector<HTMLInputElement>('#feedback-name')!;
  const emailInput = dialog.querySelector<HTMLInputElement>('#feedback-email')!;
  const websiteInput = dialog.querySelector<HTMLInputElement>('#feedback-website')!;
  const counter = dialog.querySelector<HTMLElement>('#feedback-counter')!;
  const submitBtn = dialog.querySelector<HTMLButtonElement>('#feedback-submit')!;
  const closeBtn = dialog.querySelector<HTMLButtonElement>('#feedback-close')!;

  let sent = false;
  let sending = false;
  let closeTimer: number | undefined;
  // Old browsers without <dialog> support have no close(); hide it by hand there.
  const closeDialog = () => {
    if (typeof dialog.close === 'function') dialog.close();
    else if (dialog.hasAttribute('open')) {
      dialog.removeAttribute('open');
      dialog.dispatchEvent(new Event('close'));
    }
  };
  const closeSoon = (ms: number) => {
    window.clearTimeout(closeTimer);
    closeTimer = window.setTimeout(closeDialog, ms);
  };

  messageInput.addEventListener('input', () => {
    counter.textContent = `${messageInput.value.length} / ${MAX_MESSAGE_LENGTH}`;
  });

  closeBtn.addEventListener('click', closeDialog);
  // Close on a click on the dimmed backdrop only. The dialog element itself also
  // receives clicks in its own padding, and a text selection that ends outside the
  // box, so check where the press started and ended rather than e.target alone.
  let pressStartedOutside = false;
  const outsideBox = (e: MouseEvent): boolean => {
    const r = dialog.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  dialog.addEventListener('mousedown', (e) => {
    pressStartedOutside = e.target === dialog && outsideBox(e);
  });
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog && pressStartedOutside && outsideBox(e)) closeDialog();
    pressStartedOutside = false;
  });

  function clearErrors(): void {
    for (const el of Array.from(dialog.querySelectorAll<HTMLElement>('.error'))) {
      el.hidden = true;
      el.textContent = '';
    }
    for (const el of Array.from(dialog.querySelectorAll<HTMLElement>('[aria-invalid]'))) {
      el.removeAttribute('aria-invalid');
      el.removeAttribute('aria-describedby');
    }
  }

  function showErrors(errors: FeedbackFieldErrors): void {
    let first: HTMLElement | null = null;
    for (const [key, message] of Object.entries(errors)) {
      const errorEl = dialog.querySelector<HTMLElement>(`#feedback-error-${key}`);
      const input = dialog.querySelector<HTMLElement>(`#feedback-${key}`);
      if (errorEl && message) {
        errorEl.textContent = message;
        errorEl.hidden = false;
        if (input) {
          input.setAttribute('aria-invalid', 'true');
          input.setAttribute('aria-describedby', errorEl.id);
          first ??= input;
        }
      }
    }
    first?.focus();
  }

  function setStatus(message: string, kind: 'error' | 'success' | '' = ''): void {
    statusEl.innerHTML = '';
    if (!message) return;
    const banner = document.createElement('div');
    banner.className = `status-banner ${kind}`;
    banner.textContent = message;
    statusEl.appendChild(banner);
  }

  function resetForm(): void {
    form.reset();
    counter.textContent = `0 / ${MAX_MESSAGE_LENGTH}`;
    clearErrors();
    setStatus('');
    submitBtn.disabled = false;
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    clearErrors();
    setStatus('');

    if (isFeedbackHoneypotTriggered(websiteInput.value)) {
      sent = true;
      setStatus('Thanks. I read every one of these.', 'success');
      closeSoon(1200);
      return;
    }

    const result = validateFeedbackDraft({
      message: messageInput.value,
      email: emailInput.value,
      name: nameInput.value,
      website: websiteInput.value,
    });

    if (!result.valid || !result.value) {
      showErrors(result.errors);
      return;
    }

    submitBtn.disabled = true;
    sending = true;
    setStatus('Sending…', '');

    insertFeedback({
      app: 'planmeter',
      message: result.value.message,
      email: result.value.email,
      name: result.value.name,
      // The database keeps at most 200 characters for the page; long compare links are cut.
      page: (window.location.hash || '#/').slice(0, 200),
    })
      .then((res) => {
        sending = false;
        if (res.ok) {
          // Keep Send disabled until the dialog closes, so a second press can't send it twice.
          if (!dialog.open) {
            // Closed while it was sending: clear it now, since no close event will follow,
            // and say it went through, so reopening doesn't look like it was lost.
            resetForm();
            setStatus('Your last message was sent. Thanks.', 'success');
            return;
          }
          sent = true;
          setStatus('Thanks. I read every one of these.', 'success');
          closeSoon(1500);
        } else {
          submitBtn.disabled = false;
          setStatus(
            res.rateLimited
              ? "That's the most messages for now. Your text is still here, so try again in a minute."
              : "That didn't send. Try again in a minute.",
            'error',
          );
        }
      })
      .catch(() => {
        sending = false;
        submitBtn.disabled = false;
        setStatus("That didn't send. Try again in a minute.", 'error');
      });
  });

  // A message that was sent is cleared. One that wasn't (Esc, the close button, a
  // click outside) stays, so closing by accident doesn't lose what was typed.
  dialog.addEventListener('close', () => {
    // A pending auto-close belongs to this visit; it mustn't shut the next one.
    window.clearTimeout(closeTimer);
    if (sent) resetForm();
    else if (!sending) {
      clearErrors();
      setStatus('');
      submitBtn.disabled = false;
    }
    sent = false;
  });

  return dialog;
}

export function openFeedbackDialog(): void {
  if (!dialogEl) dialogEl = buildDialog();
  if (!dialogEl.isConnected) document.body.appendChild(dialogEl);
  if (typeof dialogEl.showModal === 'function') dialogEl.showModal();
  else dialogEl.setAttribute('open', '');
}
