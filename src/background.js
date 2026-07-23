// background.js
//
// Talks to Paritok's hosted API and returns a compressed version of whatever
// prompt/context the content script sends it. Also tracks aggregate
// token-savings stats so the popup can show a running total.
//
// The API host, path, and model are fixed (not user-configurable) — see
// PARITOK_API_BASE / PARITOK_MODEL below. If Paritok's real request/response
// shape differs from what's assumed here, this is the only place that needs
// to change.

const PARITOK_API_BASE = "https://www.paritok.com/api";
const PARITOK_MODEL = "paritok-4b-v1";

const DEFAULTS = {
  apiKey: "",
  enabled: true,
  autoThreshold: 120, // only offer compression above this many tokens
};

async function getSettings() {
  const stored = await chrome.storage.local.get(Object.keys(DEFAULTS));
  return { ...DEFAULTS, ...stored };
}

const COMPRESSION_SYSTEM_PROMPT = `You compress prompts before they are sent to a larger, more expensive language model.
Rewrite the user's message to use as few tokens as possible while preserving:
- every instruction, question, and constraint
- all code, numbers, names, and quoted text exactly as-is
- the original meaning and intent
Cut filler words, redundant phrasing, and pleasantries. Do not add commentary, explanations, or quotation marks around your answer — output ONLY the rewritten prompt.`;

async function callParitok(content, query, settings) {
  if (!settings.apiKey) {
    throw new Error("no_api_key");
  }

  const url = `${PARITOK_API_BASE}/compress`;
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${settings.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        content,
        query,
        kind: "file_read"
      })
    });
  } catch (networkErr) {
    // fetch() only throws for network-level failures (DNS, offline, blocked
    // by host_permissions, CORS, etc.) — it does NOT throw on 4xx/5xx. If
    // you see this in the service worker console, the request never
    // reached Paritok at all.
    console.error("[Paritok Trim] network error calling", url, networkErr);
    throw new Error(`network_error: ${networkErr.message}`);
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error("[Paritok Trim] Paritok returned", res.status, body);
    throw new Error(`http_${res.status}: ${body || res.statusText}`);
  }

  const data = await res.json();

  if (typeof data.compressed !== "string") {
    console.error("[Paritok Trim] unexpected response shape", data);
    throw new Error("bad_response_shape");
  }

  return data.compressed;
}

async function recordSavings(beforeTokens, afterTokens) {
  const { stats } = await chrome.storage.local.get("stats");
  const next = {
    compressions: (stats?.compressions || 0) + 1,
    tokensBefore: (stats?.tokensBefore || 0) + beforeTokens,
    tokensAfter: (stats?.tokensAfter || 0) + afterTokens,
  };
  await chrome.storage.local.set({ stats: next });
  return next;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "PARITOK_COMPRESS") {
  getSettings()
    .then((settings) =>
      callParitok(
        message.text,
        "Compress this prompt while preserving all meaning.",
        settings
      )
    )
    .then((compressed) =>
      sendResponse({ ok: true, compressed })
    )
    .catch((err) =>
      sendResponse({ ok: false, error: String(err.message || err) })
    );

  return true;
}

  if (message?.type === "PARITOK_RECORD_SAVINGS") {
    recordSavings(message.beforeTokens, message.afterTokens).then((stats) =>
      sendResponse({ ok: true, stats })
    );
    return true;
  }

  if (message?.type === "PARITOK_GET_SETTINGS") {
    getSettings().then((settings) => sendResponse({ ok: true, settings }));
    return true;
  }
});
