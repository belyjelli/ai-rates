/**
 * The 90-day unlock. The public page renders the 30-day map for everyone and this script asks the
 * member site for a member pass, then fetches the private 90-day fragment with it. No pass, no trial
 * or an expired trial leaves the 30-day map in place and shows the trial panel.
 *
 * The pass is the same live pass the member tabs use; it is short-lived, and the fragment endpoint is
 * private and no-store, so the 90-day data is never in the public page or its cache.
 */
export const SENTIMENT_SCRIPT = `(() => {
  const button = document.querySelector("[data-sent-90]");
  if (!button) return;
  const lock = document.querySelector("[data-sent-lock]");
  const showLock = () => {
    if (lock) {
      lock.hidden = false;
      try { lock.scrollIntoView({ block: "nearest" }); } catch {}
    }
  };
  button.addEventListener("click", async () => {
    if (button.disabled) return;
    button.disabled = true;
    const label = button.textContent;
    button.textContent = "Checking…";
    try {
      const passRes = await fetch("https://member.airrates.net/api/live-pass", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "member" }),
      });
      if (!passRes.ok) { showLock(); return; }
      const { pass } = await passRes.json();
      if (typeof pass !== "string") { showLock(); return; }
      const mapRes = await fetch("/data/sentiment-map?window=90d", {
        headers: { "x-live-pass": pass },
      });
      if (!mapRes.ok) { showLock(); return; }
      const html = await mapRes.text();
      const map = document.querySelector("[data-sent-map]");
      if (map && html) map.outerHTML = html;
      else showLock();
    } catch {
      showLock();
    } finally {
      if (document.body.contains(button)) {
        button.disabled = false;
        button.textContent = label;
      }
    }
  });
})();`;
