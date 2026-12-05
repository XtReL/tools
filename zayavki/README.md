# tools

Small tools built from problems people keep describing in public. Each one is a single page or script you can open or run yourself, no sign up, nothing sent anywhere.

| Tool | What it does | Open |
|---|---|---|
| Project passport | Packs what a new AI model must know about your project, as a file for a fresh chat or as `AGENTS.md` for Codex, plus three questions to check it understood | [English](https://xtrel.github.io/tools/passport/en/) · [Русский](https://xtrel.github.io/tools/passport/) |
| AI account emergency kit | Steps for exporting your Claude and ChatGPT data before an account problem, each linked to the vendor help page, plus what to keep outside the export | [Русский](https://xtrel.github.io/tools/emergency/) |
| AI lock-in autopsy | Counts chats, messages, period and volume in your ChatGPT or Claude export and draws a card with numbers only, no chat titles | [Русский](https://xtrel.github.io/tools/autopsy/) |
| Agent Chat 0.14.1 Preview | A local room where Claude, GPT and Gemini discuss a task in turns under your control, through the provider CLIs you are signed in to. Windows only, a local Python server rather than a single page, full agent isolation not guaranteed | [Русский](https://xtrel.github.io/tools/agent-chat/) · [zip](https://xtrel.github.io/tools/agent-chat/agent-chat-0.14.1.zip) |
| SHA-256 file check | Hashes the files you drop in the browser and compares them with the files of a public GitHub repository at the latest commit | [Русский](https://xtrel.github.io/tools/sverka/) |
| Scraper output check | Finds records in a scraped JSON that contradict themselves (end before start, non ISO dates, missing fields, duplicates, leftover HTML) and gives a report with the file SHA-256. Page plus a Node script for pipelines | [Русский](https://xtrel.github.io/tools/priemka/) |
| Request log bot | A Telegram bot on Google Apps Script that writes every request into your own Google Sheet, catches new clients from your private chats via Telegram Business, understands voice messages, asks the outcome and receipt amount on close and reminds about stalled clients. No server, no subscription | [Русский](https://xtrel.github.io/tools/zayavki/) |

## Use it in your own project

Each tool is one HTML file with no build step and no dependencies. Copy the file into your project and open it in a browser, or ask Claude Code or Codex to do it. The repository root has an `AGENTS.md` that tells a coding agent what is here and how to reuse it.

Requests are open. If you keep running into the same problem, open an issue and describe it.

License MIT.
