# AGENTS.md

This repository is a set of small standalone tools. Read this before reusing or changing anything here.

## What is here
- `passport/` Project passport. Russian page `index.html`, English page `en/index.html`. It turns a project description into a file for a new chat or an `AGENTS.md` for Codex. Sample output is in `passport/examples/AGENTS.md`.
- `emergency/` AI account emergency kit, Russian page. Steps for exporting Claude and ChatGPT data, each step linked to the vendor help page.
- `autopsy/` AI lock-in autopsy, Russian page. Reads a ChatGPT or Claude `conversations.json` in the browser and draws a card with counts only. Chat titles stay on screen and never reach the card.
- `agent-chat/` Agent Chat 0.14.1 Preview, Russian page with a download link to `agent-chat-0.14.1.zip`. A local Python server for Windows where Claude, GPT and Gemini discuss a task through the provider CLIs. The owner approved it as an exception to the single file rule.
- `sverka/` SHA-256 file check, Russian page. Hashes the files the user drops in the browser and compares them with the files of a public GitHub repository at the latest commit of a branch. The user's files never leave the browser.
- `priemka/` Scraper output check, Russian page plus `cli.js` for Node 18+. Finds records in a JSON array that contradict themselves (end before start, non ISO dates, missing required fields, duplicates, leftover HTML, broken encoding) and reports the file SHA-256. The check code is identical in `index.html` and `cli.js`; change both together. The file never leaves the browser; the page fetches only a URL the user enters or the demo file from raw.githubusercontent.com.
- `zayavki/` Request log bot, Russian page plus `Code.gs`. A Telegram bot on Google Apps Script that writes requests into the owner's Google Sheet, with take and close buttons, outcome and amount on close, voice transcription (optional STT_KEY), files saved to Drive, capture of new clients from the owner's private chats via Telegram Business, a daily reminder and /list, /report. The code shown on the page is the same as `Code.gs`; change both together. The script calls api.telegram.org, the owner's Google Drive and, only with STT_KEY set, the transcription endpoint.
- `index.html` Catalog served at https://xtrel.github.io/tools/

## How the tools are built
Each page is one self contained HTML file with inline CSS and JavaScript. No build step and no dependencies. All pages load Cloudflare Web Analytics by the owner's decision. Some pages also load the Google Fonts stylesheet and still work without it. `sverka/` also calls api.github.com and downloads repository files from raw.githubusercontent.com. Data typed into the passport stays in the browser (localStorage).

## Reusing a tool in another project
- Copy the page file you need into the other project. It opens straight from disk.
- Keep the MIT notice from `LICENSE` when you copy.
- For the passport output, save the generated file as `AGENTS.md` in the root of the project you are moving.

## Rules for changes in this repository
- Keep each tool a single file without a build step.
- New outside requests, analytics or trackers only by the owner's decision.
- Every new tool page loads Cloudflare Web Analytics with the same tag and token as the other pages, and the page text honestly describes every request it makes to the network.
- Facts on the emergency page come only from the vendor help pages it links to. Do not add a fact that can't be traced to one of them.
- A new tool goes into its own folder with `index.html` and `README.md`, plus a row in the root `README.md` and a card in `index.html`.
- A direct request from the repository owner overrides this file.
