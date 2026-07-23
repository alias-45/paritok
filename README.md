# Paritok Trim

[![Built with Paritok](https://img.shields.io/badge/Built%20with-Paritok-c9a227)](https://github.com/Paritok-official/paritok-4b-v1)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)

A browser extension that sits on top of ChatGPT and Claude.ai and shrinks your
prompt **before** it's sent — using Paritok's hosted 4B model to rewrite the
draft as few tokens as possible, without dropping any instruction, code block,
or detail. It shows you the before/after token count for every message you
choose to trim.

Built with [Paritok](https://github.com/Paritok-official/paritok-4b-v1).

## The problem

Most token spend in a long chat isn't the model "thinking" — it's the user's
own draft: pasted stack traces, meandering context, repeated phrasing, whole
paragraphs of throat-clearing before the actual question. That's tokens
billed to a large, expensive model for text a much smaller model could have
tightened up first.

Paritok Trim uses Paritok — a small, cheap, hosted model — as a pre-processing
pass: it rewrites your draft to say the same thing in fewer tokens, and only
the compressed version gets sent to ChatGPT or Claude. You see the exact
token delta before you commit to it.

## How it works

1. **Content script** watches the composer on `chatgpt.com`, `chat.openai.com`,
   and `claude.ai`, and shows a live token count using a real `cl100k_base`
   BPE tokenizer (bundled from [`gpt-tokenizer`](https://www.npmjs.com/package/gpt-tokenizer),
   not a character-count guess).
2. Once your draft crosses a configurable length (120 tokens by default), a
   **"Trim with Paritok"** button appears.
3. Clicking it sends the draft to Paritok's hosted API with a system prompt
   instructing it to compress the text while preserving every instruction,
   code block, number, and quoted string.
4. The extension shows `before → after` token counts and the percentage
   saved. You choose **Use trimmed version** or **Keep original** — nothing
   is sent anywhere without your say-so.
5. Accepted savings are logged locally so the popup can show a running total
   of tokens saved across every session.

All of Paritok's actual GPU work happens through your own hosted API key —
every trim you accept is a real inference call on Paritok's server, visible
on your Paritok dashboard.

## Install (developer mode, unpacked)

1. Clone this repo.
2. Go to `chrome://extensions`, enable **Developer mode**.
3. Click **Load unpacked** and select this folder.
4. Click the extension icon → paste in your Paritok API key (and adjust the
   base URL / model name if yours differ from the defaults) → **Save
   settings**.
5. Open ChatGPT or Claude.ai and start typing — the token badge appears near
   the bottom-right of the page once the composer is detected.

## Project layout

```
manifest.json          MV3 manifest
src/background.js      Calls the Paritok API, tracks aggregate stats
src/content.js         Finds the composer, shows the trim UI
src/content.css        Styling for the floating panel
src/popup.html/js/css  Settings + stats popup
build-src/             Source for the bundled tokenizer (not shipped as-is)
dist/tokenizer.bundle.js  Prebuilt cl100k_base tokenizer, no build step needed to install
icons/                 Extension icons
```

## A note on the Paritok API shape

Paritok's own API docs weren't available while building this, so
`src/background.js` assumes an OpenAI-compatible
`POST {baseUrl}/chat/completions` endpoint (the common shape for hosted GPU
inference), with the base URL, model name, and API key all editable from the
popup. If Paritok's real request/response format differs, `callParitok()` in
`src/background.js` is the only place that needs to change — every other
file talks to Paritok only through that function.

## Rebuilding the tokenizer bundle

The prebuilt tokenizer at `dist/tokenizer.bundle.js` is checked in so the
extension works immediately after cloning. To rebuild it after changing
`build-src/tokenizer-entry.js`:

```bash
npm install
npx esbuild build-src/tokenizer-entry.js --bundle --format=iife --outfile=dist/tokenizer.bundle.js
```

## License

Apache 2.0 — see [LICENSE](LICENSE).
