import skillText from '../../skills/planmeter/SKILL.md?raw';
import { routeHref } from './router';

/** The agent skill, ready to copy or download, with three steps on how to use it. */
export function renderSkill(): HTMLElement {
  const section = document.createElement('section');
  section.className = 'container';
  section.innerHTML = `
    <div class="card">
      <h1 class="page-title">The PlanMeter agent skill</h1>
      <p class="muted">
        One file you give to your AI agent. It works as a Claude skill, or pasted as a prompt into
        a Grok bot, Codex, Cursor or any chat. The agent does the measuring, and this dashboard
        does the comparing, so it costs your agent very little usage.
      </p>
      <ol class="skill-steps">
        <li><strong>Give it to your agent.</strong> Save it as <code>SKILL.md</code> in your agent's skills folder (for Claude Code, <code>~/.claude/skills/planmeter/SKILL.md</code>), or paste it into the chat once.</li>
        <li><strong>Finish a session and say "log this to PlanMeter".</strong> The agent counts its own work from git, fills in your plan and price, and asks you one short question.</li>
        <li><strong>Paste its report on <a href="${routeHref('log')}">Log a session</a></strong>, or open the link it prints, which fills the form for you. The dashboard checks it, you press Save, and it joins the leaderboard and your <a href="${routeHref('mine')}">My usage</a> page.</li>
      </ol>
      <div class="cta-row">
        <button type="button" class="btn primary" id="skill-copy">Copy the skill</button>
        <a class="btn" id="skill-download" download="SKILL.md">Download SKILL.md</a>
      </div>
      <p class="hint" id="skill-copy-status" role="status" aria-live="polite"></p>
    </div>
    <div class="card">
      <h2 class="h3">The skill</h2>
      <pre class="skill-text" tabindex="0"></pre>
    </div>
  `;

  section.querySelector<HTMLElement>('.skill-text')!.textContent = skillText;
  const download = section.querySelector<HTMLAnchorElement>('#skill-download')!;
  download.href = `data:text/markdown;charset=utf-8,${encodeURIComponent(skillText)}`;

  const status = section.querySelector<HTMLElement>('#skill-copy-status')!;
  section.querySelector('#skill-copy')!.addEventListener('click', () => {
    const done = () => (status.textContent = 'Copied. Paste it into your agent.');
    const fail = () => {
      // Select the skill text for them, so copying is one keystroke or tap away.
      const pre = section.querySelector<HTMLElement>('.skill-text')!;
      const range = document.createRange();
      range.selectNodeContents(pre);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      pre.focus({ preventScroll: true });
      pre.scrollIntoView({ block: 'start', behavior: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      status.textContent = "Couldn't copy here, so the skill is selected below. Copy it from there.";
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(skillText).then(done, fail);
    else fail();
  });

  return section;
}
