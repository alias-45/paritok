// content.js
// Injected into chatgpt.com / chat.openai.com / claude.ai.
// Finds the message composer, shows a live token count, and offers to run
// the draft through Paritok to shrink it before it's sent to the (bigger,
// pricier) chat model.

(function () {
  const SELECTORS = [
    "#prompt-textarea", // ChatGPT (contenteditable div)
    'div[contenteditable="true"].ProseMirror', // Claude.ai
    'div[contenteditable="true"][role="textbox"]', // generic fallback
    "textarea", // last resort
  ];

  const STATE = {
    settings: null,
    panel: null,
    lastCompressed: null,
  };

  function findComposer() {
    for (const sel of SELECTORS) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  function getText(el) {
    if (el.tagName === "TEXTAREA") return el.value;
    return el.innerText;
  }

  // Replaces the composer's text using execCommand so React/ProseMirror's
  // own input handlers fire correctly (directly mutating .value/.innerText
  // gets silently reverted by these frameworks).
  function setText(el, text) {
    el.focus();
    document.execCommand("selectAll", false, null);
    document.execCommand("insertText", false, text);
  }

  function countTokens(text) {
    if (window.ParitokTokenizer) return window.ParitokTokenizer.countTokens(text);
    return Math.ceil((text || "").length / 4);
  }

  function ensurePanel() {
    if (STATE.panel) return STATE.panel;

    const panel = document.createElement("div");
    panel.id = "paritok-trim-panel";
    panel.innerHTML = `
      <div class="pt-row pt-summary">
        <span class="pt-badge" id="pt-token-count">0 tokens</span>
        <button class="pt-btn pt-trim-btn" id="pt-trim-btn">Trim with Paritok</button>
      </div>
      <div class="pt-diff" id="pt-diff" hidden>
        <div class="pt-diff-stats" id="pt-diff-stats"></div>
        <div class="pt-diff-actions">
          <button class="pt-btn pt-btn-primary" id="pt-accept-btn">Use trimmed version</button>
          <button class="pt-btn pt-btn-ghost" id="pt-discard-btn">Keep original</button>
        </div>
      </div>
      <div class="pt-error" id="pt-error" hidden></div>
    `;
    document.body.appendChild(panel);
    STATE.panel = panel;

    panel.querySelector("#pt-trim-btn").addEventListener("click", onTrimClick);
    panel.querySelector("#pt-accept-btn").addEventListener("click", onAcceptClick);
    panel.querySelector("#pt-discard-btn").addEventListener("click", onDiscardClick);

    return panel;
  }

  function showError(msg) {
    const panel = ensurePanel();
    const errEl = panel.querySelector("#pt-error");
    errEl.textContent = msg;
    errEl.hidden = false;
    setTimeout(() => (errEl.hidden = true), 5000);
  }

  // Returns true if this content script's connection to the extension is
  // still alive. It goes stale (without the page reloading) whenever the
  // extension itself is reloaded/updated from chrome://extensions while
  // this tab was already open — chrome.runtime.id becomes undefined and
  // any sendMessage() call throws "Extension context invalidated."
  function isContextValid() {
    return !!(chrome.runtime && chrome.runtime.id);
  }

  // Wraps chrome.runtime.sendMessage so an invalidated context surfaces as
  // a friendly on-page message (via the callback's res.ok === false) instead
  // of an uncaught exception.
  function safeSendMessage(message, callback) {
    if (!isContextValid()) {
      callback?.({ ok: false, error: "context_invalidated" });
      return;
    }
    try {
      chrome.runtime.sendMessage(message, (res) => {
        if (chrome.runtime.lastError) {
          callback?.({ ok: false, error: "context_invalidated" });
          return;
        }
        callback?.(res);
      });
    } catch (err) {
      callback?.({ ok: false, error: "context_invalidated" });
    }
  }

  async function onTrimClick() {
    const composer = findComposer();
    if (!composer) return;
    const text = getText(composer);
    if (!text || !text.trim()) return;

    const trimBtn = STATE.panel.querySelector("#pt-trim-btn");
    trimBtn.disabled = true;
    trimBtn.textContent = "Trimming…";

    safeSendMessage({ type: "PARITOK_COMPRESS", text }, (res) => {
      trimBtn.disabled = false;
      trimBtn.textContent = "Trim with Paritok";

      if (!res || !res.ok) {
        const err = res?.error || "unknown error";
        let reason;
        if (err === "no_api_key") {
          reason = "Add your Paritok API key in the extension popup first.";
        } else if (err === "context_invalidated") {
          reason = "Paritok Trim was updated — refresh this page to reconnect.";
        } else if (err.startsWith("network_error")) {
          reason = "Couldn't reach Paritok's server — check your connection.";
        } else if (err.startsWith("http_401") || err.startsWith("http_403")) {
          reason = "Paritok rejected the API key — check it in the extension popup.";
        } else {
          reason = `Paritok request failed: ${err}`;
        }
        showError(reason);
        return;
      }

      const before = countTokens(text);
      const after = countTokens(res.compressed);
      const pct = before > 0 ? Math.max(0, Math.round((1 - after / before) * 100)) : 0;

      STATE.lastCompressed = { original: text, compressed: res.compressed, before, after };

      const diff = STATE.panel.querySelector("#pt-diff");
      const stats = STATE.panel.querySelector("#pt-diff-stats");
      stats.textContent = `${before} → ${after} tokens (−${pct}%)`;
      diff.hidden = false;
    });
  }

  function onAcceptClick() {
    const composer = findComposer();
    if (!composer || !STATE.lastCompressed) return;
    setText(composer, STATE.lastCompressed.compressed);

    safeSendMessage(
      {
        type: "PARITOK_RECORD_SAVINGS",
        beforeTokens: STATE.lastCompressed.before,
        afterTokens: STATE.lastCompressed.after,
      },
      (res) => {
        if (!res || !res.ok) {
          // The composer text was already swapped in above, so the trim
          // itself still "worked" for the user — this only means the
          // running savings counter didn't update this one time.
          showError("Paritok Trim was updated — refresh this page to keep tracking savings.");
        }
      }
    );

    STATE.panel.querySelector("#pt-diff").hidden = true;
    STATE.lastCompressed = null;
    updateBadge();
  }

  function onDiscardClick() {
    STATE.panel.querySelector("#pt-diff").hidden = true;
    STATE.lastCompressed = null;
  }

  function updateBadge() {
    const composer = findComposer();
    const panel = ensurePanel();
    const badge = panel.querySelector("#pt-token-count");
    const trimBtn = panel.querySelector("#pt-trim-btn");

    if (!composer) {
      panel.style.display = "none";
      return;
    }
    panel.style.display = "block";

    const text = getText(composer);
    const tokens = countTokens(text);
    badge.textContent = `${tokens} token${tokens === 1 ? "" : "s"}`;

    const threshold = STATE.settings?.autoThreshold ?? 120;
    trimBtn.hidden = tokens < threshold || !text.trim();
  }

  function attachObservers() {
  let updateTimer;

  const observer = new MutationObserver(() => {
    clearTimeout(updateTimer);
    updateTimer = setTimeout(updateBadge, 200);
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
  });

  document.addEventListener(
    "input",
    (e) => {
      if (SELECTORS.some((sel) => e.target.matches?.(sel))) {
        clearTimeout(updateTimer);
        updateTimer = setTimeout(updateBadge, 200);
      }
    },
    true
  );

  setInterval(updateBadge, 1500); // safety net
}

  safeSendMessage({ type: "PARITOK_GET_SETTINGS" }, (res) => {
    STATE.settings = res?.settings || {};
    ensurePanel();
    attachObservers();
    updateBadge();
  });
})();
