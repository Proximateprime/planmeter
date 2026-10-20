export function renderAbout(): HTMLElement {
  const section = document.createElement('section');
  section.className = 'container';
  section.innerHTML = `
    <div class="card">
      <h2>About &amp; methodology</h2>

      <h3>Why medians, not averages</h3>
      <p>
        Work output is skewed &mdash; most sessions are modest, a few are huge (a greenfield
        scaffold, a marathon agent run). A mean gets dragged around by those few huge sessions;
        the <strong>median</strong> (the middle value when sorted) stays representative of what a
        typical user actually gets. We also show the interquartile range (p25&ndash;p75) so you
        can see the spread, not just the midpoint.
      </p>

      <h3>Outlier detection</h3>
      <p>
        We flag outliers using <strong>Tukey fences</strong>: compute Q1 and Q3 of the data, and
        flag anything outside <code>Q1 &minus; 1.5&times;IQR</code> or
        <code>Q3 + 1.5&times;IQR</code>. Because work and usage data are right-skewed (lots of
        small values, a long tail of large ones), we compute the fences on a
        <strong>log scale</strong> (<code>ln(value + 1)</code>) so the method isn't fooled by that
        skew. We only flag outliers for a plan once it has at least 4 entries for that metric.
        Flagged entries are marked in the entries table; the "exclude flagged outliers" toggle
        (on by default) drops them from the median/IQR calculation so a single huge outlier
        session can't dominate a plan's reputation.
      </p>

      <h3>Normalising across usage windows</h3>
      <p>
        Plans measure usage over different windows &mdash; a 5-hour window, a week, or a month.
        To compare "% of limit used" across windows, we convert it to a
        <strong>monthly-equivalent percentage</strong> by dividing by the number of that window's
        resets in an average month (30.44 days): monthly windows pass through unchanged; weekly
        is divided by <code>30.44/7 &asymp; 4.35</code>; 5-hour windows are divided by
        <code>30.44&times;24/5 &asymp; 146.1</code>. This is a <strong>ceiling comparison</strong>:
        it assumes you could fully exhaust every single reset of a short window all month long,
        which in practice is rare. Treat "per dollar" numbers as an upper bound on value, not a
        guarantee.
      </p>
      <p>
        From there, <code>work_per_dollar = work / (price &times; monthlyFraction)</code>, where
        <code>monthlyFraction</code> is the monthly-equivalent percentage expressed as a fraction.
        Entries with a price of $0 are excluded from per-dollar stats (shown separately with a
        note) since the ratio is undefined.
      </p>

      <h3>Limitations</h3>
      <ul>
        <li>All data is <strong>self-reported</strong> on the honor system &mdash; there's no
          verification against an actual usage dashboard.</li>
        <li>"% of limit used" depends on each person reading their own plan's usage page
          correctly and at the right time.</li>
        <li>Sample sizes vary a lot by plan; we show a "low sample" badge below n&nbsp;=&nbsp;5
          and rank those plans separately so a single enthusiastic logger can't look like a
          verdict.</li>
        <li>Default prices are commonly-advertised list prices as of when this app was built.
          Promotions, team plans, and regional pricing vary &mdash; always confirm your own
          price when logging.</li>
      </ul>

      <h3>Privacy</h3>
      <p>
        There are no accounts. We store exactly the fields in the submission form: plan, price,
        task type, work measures, % of limit, window, date, and an optional note. For spam/abuse
        control, the database briefly keeps a <strong>salted hash</strong> of your IP address
        (never the IP itself) to enforce a rate limit of 5 submissions/hour and 20/day &mdash;
        that hash is deleted after 2 days and is never exposed to the public API.
      </p>
    </div>
  `;
  return section;
}
