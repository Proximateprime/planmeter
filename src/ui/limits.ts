import { formatShortDate } from '../lib/local-date';
import { escapeHtml } from '../lib/safe-dom';
import { PLANS, planLabel, type PlanId } from '../config/plans';
import { generateExampleData } from '../lib/example-data';
import { WORK_MEASURES, type WorkMeasure } from '../lib/leaderboard';
import { computeLimitTrend, MIN_TREND_SAMPLE, RECENT_DAYS, VERDICT_TEXT, type LimitTrend } from '../lib/limit-trend';
import { errorCard, exampleBanner, loadingCard, loadLogs, noSessionsCard, nowFor, type LoadedData } from './data-loader';
import { routeHref } from './router';
import { rebuildKeepingFocus } from './keep-focus';

function formatNumber(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  return value.toLocaleString(undefined, { maximumFractionDigits: abs >= 100 ? 0 : abs >= 10 ? 1 : 2 });
}

function changeText(trend: LimitTrend): string {
  if (trend.change === null) return '—';
  const sign = trend.change > 0 ? '+' : '';
  return `${sign}${Math.round(trend.change * 100)}%`;
}

/** Has any plan's limit changed? Work per 1% of a month's limit, recent vs before. */
export function renderLimits(): HTMLElement {
  const section = document.createElement('section');
  section.className = 'container';
  let data: LoadedData = { logs: null, error: null };
  let showExample = false;
  let measure: WorkMeasure = 'lines_changed';
  // Until someone picks a plan, show the one with the most sessions.
  let detailPlan: PlanId | null = null;

  // Only the newest load may change the page, so a slow failed try can't undo a later success.
  let loadGeneration = 0;
  const load = () => {
    const generation = ++loadGeneration;
    loadLogs((d) => {
      if (generation !== loadGeneration) return;
      data = d;
      render();
    });
  };
  // Retry shows the loading card while it tries again.
  const reload = () => {
    data = { logs: null, error: null };
    render();
    load();
  };
  load();

  function render(): void {
    rebuildKeepingFocus(section, renderNow);
  }

  function renderNow(): void {
    section.innerHTML = '';
    if (showExample)
      section.appendChild(
        exampleBanner(() => {
          showExample = false;
          render();
        }),
      );

    const intro = document.createElement('div');
    intro.className = 'card';
    intro.innerHTML = `
      <h1 class="page-title">Have the limits changed?</h1>
      <p class="muted">
        If the same work starts using more of a plan's limit, the plan got tighter, whatever the
        pricing page says. This compares work per 1% of a month's limit over the last
        ${RECENT_DAYS} days with the weeks before. <a href="${routeHref('about')}">How the windows are compared</a>.
      </p>
      <div class="inline-fields">
        <div class="field">
          <label for="limits-measure">Work measure</label>
          <select id="limits-measure">${WORK_MEASURES.map((m) => `<option value="${m.id}">${m.label}</option>`).join('')}</select>
        </div>
      </div>
      <div class="checkbox-row">
        <input type="checkbox" id="limits-example" ${showExample ? 'checked' : ''} />
        <label for="limits-example">Show example data (fake, for layout only)</label>
      </div>
    `;
    const measureSelect = intro.querySelector<HTMLSelectElement>('#limits-measure')!;
    measureSelect.value = measure;
    measureSelect.addEventListener('change', () => {
      measure = measureSelect.value as WorkMeasure;
      render();
    });
    intro.querySelector('#limits-example')!.addEventListener('change', (e) => {
      showExample = (e.target as HTMLInputElement).checked;
      render();
    });
    section.appendChild(intro);

    if (!showExample && data.logs === null) {
      section.appendChild(loadingCard());
      return;
    }
    if (!showExample && data.error) section.appendChild(errorCard(data.error, reload));

    const logs = showExample ? generateExampleData(1500) : data.logs ?? [];
    const now = nowFor(logs, showExample);
    const trends = PLANS.filter((p) => p.id !== 'other').map((p) => computeLimitTrend(logs, p.id, measure, now));

    // Plans nobody has logged go on one line under the table, not a row of dashes each.
    const withData = trends.filter((t) => t.weeks.length > 0);
    const withoutData = trends.filter((t) => t.weeks.length === 0);
    if (withData.length === 0 && logs.length > 0) {
      // Sessions exist, just none this page can use: say why rather than "no sessions yet".
      const measureName = WORK_MEASURES.find((m) => m.id === measure)?.label.toLowerCase() ?? 'this work measure';
      const onlyOther = logs.every((l) => l.plan === 'other');
      const card = document.createElement('div');
      card.className = 'card empty-state';
      card.innerHTML = onlyOther
        ? `<h2>No listed plans logged yet</h2>
        <p class="muted">Every session so far is under Other, and this page tracks the listed plans only.</p>`
        : `<h2>No ${escapeHtml(measureName)} logged yet</h2>
        <p class="muted">Sessions are logged, but none on a listed plan report ${escapeHtml(measureName)}. Pick another work measure above.</p>`;
      section.appendChild(card);
      return;
    }
    if (withData.length === 0) {
      if (!data.error) {
        section.appendChild(
          noSessionsCard(
            `Once each plan has ${MIN_TREND_SAMPLE} sessions in the last ${RECENT_DAYS} days and ${MIN_TREND_SAMPLE} before that, this page shows whether its limit got tighter or looser.`,
            () => {
              showExample = true;
              render();
            },
          ),
        );
      }
      return;
    }

    const busiest = [...withData].sort((x, y) => y.recent.n + y.baseline.n - (x.recent.n + x.baseline.n))[0];
    const trend = withData.find((t) => t.plan === detailPlan) ?? busiest;

    const summary = document.createElement('div');
    summary.className = 'card';
    summary.innerHTML = `
      <h3>Plans with sessions</h3>
      <div class="table-scroll">
        <table>
          <thead><tr><th>Plan</th><th>Last ${RECENT_DAYS} days</th><th>Before</th><th>Change in work per 1%</th><th>Reading</th></tr></thead>
          <tbody>
            ${withData
              .map(
                (t) => `<tr>
                  <td><button type="button" class="link-btn" data-plan="${t.plan}" aria-pressed="${t.plan === trend.plan}">${planLabel(t.plan)}</button></td>
                  <td>${formatNumber(t.recent.median)} <span class="muted">(${t.recent.n})</span></td>
                  <td>${formatNumber(t.baseline.median)} <span class="muted">(${t.baseline.n})</span></td>
                  <td>${changeText(t)}</td>
                  <td><span class="verdict ${t.verdict}">${t.verdict === 'not_enough_data' ? 'Not enough logs' : VERDICT_TEXT[t.verdict]}</span></td>
                </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>
      ${withoutData.length ? `<p class="hint">No ${WORK_MEASURES.find((m) => m.id === measure)?.label.toLowerCase() ?? 'work'} logged yet for ${withoutData.map((t) => planLabel(t.plan)).join(', ')}.</p>` : ''}
      <p class="hint">Numbers are median work per 1% of a month's limit. Higher means more work for the same limit. The number in brackets is how many sessions each figure is built from. Pick a plan to see its weeks below.</p>
    `;
    for (const btn of Array.from(summary.querySelectorAll<HTMLButtonElement>('[data-plan]'))) {
      btn.addEventListener('click', () => {
        detailPlan = btn.dataset.plan as PlanId;
        render();
      });
    }
    section.appendChild(summary);

    const detail = document.createElement('div');
    detail.className = 'card';
    detail.innerHTML = `
      <h3>${planLabel(trend.plan)}, week by week</h3>
      <p class="verdict ${trend.verdict}">${VERDICT_TEXT[trend.verdict]}</p>
      ${
        trend.weeks.length === 0
          ? '<p class="muted">No logs for this plan yet.</p>'
          : `<div class="table-scroll"><table class="week-table">
              <thead><tr><th>Week of</th><th>Median work per 1%</th><th>Sessions</th></tr></thead>
              <tbody>${weekRows(trend.weeks.slice(-12).reverse())}</tbody>
            </table></div>`
      }
    `;
    section.appendChild(detail);
  }

  render();
  return section;
}

/** "Nov 30", with the year when it isn't this year. Week starts are dates, not instants. */

/** Week rows with a small bar beside each median, so the trend shows at a glance. */
function weekRows(weeks: { weekStart: string; n: number; medianWorkPerPct: number | null }[]): string {
  const max = Math.max(1e-9, ...weeks.map((w) => w.medianWorkPerPct ?? 0));
  return weeks
    .map((w) => {
      const pct = w.medianWorkPerPct === null ? 0 : Math.max(2, Math.round((w.medianWorkPerPct / max) * 100));
      return `<tr>
        <td>${formatShortDate(w.weekStart)}</td>
        <td><div class="week-cell"><span class="week-value">${formatNumber(w.medianWorkPerPct)}</span><span class="week-bar" aria-hidden="true"><span style="width:${pct}%"></span></span></div></td>
        <td>${w.n}</td>
      </tr>`;
    })
    .join('');
}
