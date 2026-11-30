# Project passport

Moving a project to another AI model, or into Codex, usually means explaining it again. This page packs what the new model must know into one file and gives you three questions to check that it got it.

## Use it

1. Open the page, [English](https://xtrel.github.io/tools/passport/en/) or [Русский](https://xtrel.github.io/tools/passport/). It starts filled with an example.
2. Fill in decisions with reasons, constraints, status with a mark on each item (confirmed, claimed, not verified), the next step and three questions you know the answers to.
3. Pick where you are moving it. For a new chat, paste the file as the first message. For Codex, save it in the project root as `AGENTS.md` and send the first message the page gives you.

Then mark the model's answers. If one is wrong, add what it missed and ask again in a fresh session.

## Privacy

Everything stays in your browser (localStorage). The page sends nothing anywhere.

## Files

- `index.html` Russian page
- `en/index.html` English page
- `examples/AGENTS.md` what the Codex output looks like for the sample project

Each page is one self contained HTML file. You can also download it and open it locally.
