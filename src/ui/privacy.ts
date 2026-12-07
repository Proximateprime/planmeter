import { routeHref } from './router';

export function renderPrivacy(): HTMLElement {
  const section = document.createElement('section');
  section.className = 'container';
  section.innerHTML = `
    <div class="card">
      <h1 class="page-title">Privacy</h1>
      <p>Plain words, no legal filler. Free while in early access.</p>

      <h2 class="h3">What's stored</h2>
      <p>
        When you log a session: the plan, price, model, effort level, tool/harness, task type,
        whether it got done and the kind of bug (if you logged those),
        work measures (files/lines/hours/PRs), % of limit used and its window, how long the
        limit lasted (if you logged that), how many sessions ran at once, retry/fix-up minutes, the date, and an optional note.
        There are no accounts, no names, no emails collected on the log form. A report pasted
        from your agent is read in your browser, and only the fields above are saved.
      </p>
      <p>
        If you use the feedback form ("Feedback" at the bottom of every page): your message, and your name/email only if you choose to
        type them in.
      </p>
      <p>
        For abuse control, the database briefly keeps a <strong>salted hash</strong> of your IP
        address (never the IP itself) to enforce a submission rate limit. Hashes older than 2
        days are deleted the next time anyone submits, and they're never exposed to the public API.
      </p>

      <h2 class="h3">Where it's stored</h2>
      <p>
        Supabase (Postgres), hosted on their free tier in US-East. The site itself is hosted on
        Netlify.
      </p>

      <h2 class="h3">Who can see it</h2>
      <p>
        Usage logs are public by design &mdash; that's the point of the app, so anyone can read
        and compare them. Only I (the app owner) can see feedback-form submissions; they're
        insert-only from the app's side, meaning the public app itself can't read them back.
      </p>

      <h2 class="h3">What never happens</h2>
      <p>Nothing here is sold, and nothing is used for ads. There's no tracking/analytics script.</p>

      <h2 class="h3">Deleting your data</h2>
      <p>
        There are no accounts, so there's nothing tied to you to delete automatically. The copy of
        your own sessions lives in your browser's storage, and you can remove any of them from
        <a href="${routeHref('mine')}">My usage</a>. If you want a specific submitted log removed from the public database,
        use the feedback form ("Feedback" at the bottom of every page) with enough detail to find it (date, plan, and task type) and
        I'll take care of it.
      </p>
    </div>
  `;
  return section;
}
