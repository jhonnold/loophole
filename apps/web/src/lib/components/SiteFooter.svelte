<footer>
  <a href="/how-to-play">How to play</a>
  <a href="/privacy">Privacy</a>
  <a href="/contact">Contact</a>
</footer>

<style>
  footer {
    display: flex;
    justify-content: center;
    gap: 12px;
    padding: 0 16px calc(12px + env(safe-area-inset-bottom));
  }

  a {
    min-height: 44px;
    padding: 0 8px;
    display: inline-flex;
    align-items: center;
    font-size: 14px;
    font-weight: 700;
    color: var(--ink-soft);
  }
</style>
