import { routeHref } from './router';

export function renderAbout(): HTMLElement {
  const section = document.createElement('section');
  section.className = 'container';
  section.innerHTML = `
    <div class="card">
      <h1 class="page-title">How it works</h1>

      <h2 class="h3">Why medians, not averages</h2>
      <p>
        Work output is skewed &mdash; most sessions are modest, a few are huge (a greenfield
        scaffold, a marathon agent run). A mean gets dragged around by those few huge sessions;
        the <strong>median</strong> (the middle value when sorted) stays representative of what a
        typical person actually gets. The leaderboard's <strong>typical range</strong> column shows
        where the middle half of sessions falls (the 25th to 75th percentile, also called the
        interquartile range), so you can see the spread, not just the midpoint.
      </p>

      <h2 class="h3">Outlier detection</h2>
      <p>
        I flag outliers using <strong>Tukey fences</strong>: compute Q1 and Q3 of the data, and
        flag anything outside <code>Q1 &minus; 1.5&times;IQR</code> or
        <code>Q3 + 1.5&times;IQR</code>. Because work and usage data are right-skewed (lots of
        small values, a long tail of large ones), I compute the fences on a
        <strong>log scale</strong> (<code>ln(value)</code>) so the method isn't fooled by that
        skew, and gives the same answer whatever the units. When a plan's sessions are nearly
        identical, the fences keep a minimum width, so a session has to be well over a third
        beyond the middle half to count. A plan needs at least 4 entries for a metric before
        anything gets flagged. Flagged entries are marked in the entries table; "Ignore
        outliers" (on by default) drops them from the median and typical range, and Head to
        head leaves them out too, so one huge session can't dominate a plan's reputation.
      </p>

      <h2 class="h3">Comparing across usage windows</h2>
      <p>
        Plans measure usage over different windows &mdash; a 5-hour window, a week, or a month.
        To compare "% of limit used" across windows, I convert it to a
        <strong>monthly-equivalent percentage</strong> by dividing by the number of that window's
        resets in an average month (30.44 days): monthly windows pass through unchanged; weekly
        is divided by <code>30.44/7 &asymp; 4.35</code>; 5-hour windows are divided by
        <code>30.44&times;24/5 &asymp; 146.1</code>. This is a <strong>ceiling comparison</strong>:
        it assumes you could fully exhaust every single reset of a short window all month long,
        which in practice is rare. Treat "work per $" numbers as an upper bound on value, not a
        guarantee.
      </p>
      <p>
        From there, <code>work per $ = work / (price &times; monthlyFraction)</code>, where
        <code>monthlyFraction</code> is the monthly-equivalent percentage expressed as a fraction.
        Entries with a price of $0 are excluded from per-dollar stats since the ratio is
        undefined.
      </p>
      <p>
        The other way to compare, <strong>work per 1% of the limit</strong>, leaves price out:
        <code>work / monthly-equivalent %</code>. It answers "how much gets done for the same
        slice of a month's limit", and it is the same number the Limit changes page tracks.
      </p>

      <h2 class="h3">How long a limit lasts</h2>
      <p>
        If you log how long it took to hit your plan's limit, I store it in hours (days
        &times; 24). The <a href="${routeHref('vs')}">head-to-head view</a> shows the median
        for each limit window separately, because a 5-hour window and a weekly limit can't be
        compared. A limit can't outlast its own window, so the form won't take more than 5
        hours for a 5-hour window, 7 days for weekly or 31 days for monthly.
      </p>

      <h2 class="h3">Head-to-head comparisons</h2>
      <p>
        Pick any two plans and I show medians side by side &mdash; work per $, % of limit by task
        type, and median time-to-limit for each window &mdash; plus how many logs each plan has. Below 5 logs for
        either plan, I say so plainly and mark those numbers low sample, so you know they aren't
        backed by enough data yet.
      </p>

      <h2 class="h3">My usage</h2>
      <p>
        <a href="${routeHref('mine')}">My usage</a> uses only the sessions saved in your own
        browser. For each plan and window it takes the median % of the window one session used,
        and divides 100 by it, rounded down, for "about how many sessions fit". With fewer than 3
        sessions in a group it's marked rough. It counts a session as one sitting, so if your
        sessions vary a lot in size, read it as a ballpark.
      </p>

      <h2 class="h3">Limitations</h2>
      <ul>
        <li>All data is <strong>self-reported</strong> on the honor system &mdash; there's no
          verification against an actual usage dashboard.</li>
        <li>"% of limit used" depends on each person reading their own plan's usage page
          correctly and at the right time.</li>
        <li>Sample sizes vary a lot by plan; I show a "low sample" badge below n&nbsp;=&nbsp;5
          and rank those plans separately so one enthusiastic logger can't look like a verdict.</li>
        <li>Default prices are commonly-advertised list prices as of when this app was built.
          Promotions, team plans, and regional pricing vary &mdash; always confirm your own price
          when logging.</li>
      </ul>

      <h2 class="h3">Privacy</h2>
      <p>
        See the full <a href="${routeHref('privacy')}">privacy page</a> for exactly what's stored
        and who can see it.
      </p>
    </div>
  `;
  return section;
}
