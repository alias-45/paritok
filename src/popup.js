const DEFAULTS = {
  apiKey: "",
  autoThreshold: 120,
};

async function load() {
  const stored = await chrome.storage.local.get([...Object.keys(DEFAULTS), "stats"]);
  const settings = { ...DEFAULTS, ...stored };

  document.getElementById("apiKey").value = settings.apiKey;
  document.getElementById("autoThreshold").value = settings.autoThreshold;

  const stats = stored.stats || { compressions: 0, tokensBefore: 0, tokensAfter: 0 };
  const saved = Math.max(0, stats.tokensBefore - stats.tokensAfter);
  const pct = stats.tokensBefore > 0 ? Math.round((saved / stats.tokensBefore) * 100) : 0;

  document.getElementById("stat-compressions").textContent = stats.compressions;
  document.getElementById("stat-pct").textContent = `${pct}%`;
  document.getElementById("stat-tokens").textContent = saved.toLocaleString();
}

document.getElementById("settings-form").addEventListener("submit", async (e) => {
  e.preventDefault();

  await chrome.storage.local.set({
    apiKey: document.getElementById("apiKey").value.trim(),
    autoThreshold: Number(document.getElementById("autoThreshold").value) || DEFAULTS.autoThreshold,
  });

  const msg = document.getElementById("save-msg");
  msg.hidden = false;
  setTimeout(() => (msg.hidden = true), 2000);
});

load();
