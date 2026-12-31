<!-- A guest's way into Learn, and what an account adds (PhoneGuest artboard, PRD FR-31). -->
<section aria-labelledby="first-h">
  <!-- Two threes side by side: the lines at both ends are always there. -->
  <svg viewBox="-0.35 -0.35 2.7 3.7" aria-hidden="true">
    <path class="dots" d="M0 0h0M1 0h0M2 0h0M0 1h0M1 1h0M2 1h0M0 2h0M1 2h0M2 2h0M0 3h0M1 3h0M2 3h0" />
    <text x="0.5 1.5" y="1.71 1.71">33</text>
    <path class="lines" d="M0 1v1M2 1v1" />
  </svg>
  <div>
    <h2 id="first-h">First time?</h2>
    <p>Learn the moves one at a time. Start with a zero.</p>
    <a class="moves" href="/techniques">See the moves</a>
  </div>
</section>
<p class="sign-up">You are playing as a guest, so your progress stays on this device. <a href="/signup">Sign up</a> to be ranked and keep a streak.</p>

<style>
  section {
    display: grid;
    grid-template-columns: 88px 1fr;
    align-items: center;
    gap: 14px;
  }

  svg {
    width: 88px;
    height: 88px;
    border: 2px solid var(--ai);
    background: var(--sheet);
  }

  path {
    fill: none;
    stroke: var(--ink);
    stroke-linecap: round;
  }

  .dots {
    stroke-width: 0.13;
  }

  .lines {
    stroke: var(--ai);
    stroke-width: 0.12;
  }

  text {
    fill: var(--ink);
    font-size: 0.58px;
    font-weight: 500;
    text-anchor: middle;
  }

  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 22px;
    line-height: 1.2;
  }

  p {
    margin: 0;
    font-size: 15px;
    line-height: 1.4;
  }

  a {
    color: var(--ai);
    font-weight: 700;
    text-decoration: underline;
  }

  .moves {
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    font-size: 15px;
  }

  .sign-up {
    padding-top: 12px;
    border-top: 2px solid var(--hairline);
  }
</style>
