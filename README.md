<p align="center">
  <img src="docs/banner.svg" alt="learnos: learn anything, one small step at a time" width="100%">
</p>

<p align="center">
  <b>Type a topic. Get a course built for you. Learn it step by step, on your own computer.</b>
</p>

<p align="center">
  <a href="LICENSE"><img alt="Licence: MIT" src="https://img.shields.io/badge/licence-MIT-1b1a17"></a>
  <img alt="Node 24 LTS" src="https://img.shields.io/badge/node-24%20LTS-1b1a17">
  <img alt="No account" src="https://img.shields.io/badge/account-none-1b1a17">
  <img alt="Progress is saved on your device" src="https://img.shields.io/badge/progress-saved%20on%20your%20device-1b1a17">
  <img alt="English only" src="https://img.shields.io/badge/language-English-1b1a17">
</p>

---

# learnos

Type any topic. learnos builds a course for it, live, and teaches it one small step at a time. It runs on your own computer. Your progress is saved there, and what you type goes to the AI provider you choose.

## What it does
- Builds a course from the topic, level and country you type in one text box. An AI writes it, so it can make mistakes. Check anything important.
- Teaches in steps: notice, name, explain, quantify, model, formalise, design, frontier.
- Aims for examples from your own country, and links to real sources.
- Asks you to try before it tells you. Answers are checked on the server, so the tutor can't just reveal them. When you miss, you get hints, never the answer.
- No streaks, points or posts. You move on when about 75% of your answers are right.

## Run it

You need [Node.js 24 LTS](https://nodejs.org).

**Windows (easiest):** download `get-learnos-windows.bat` from this repo and double-click it. It installs everything and opens the app.

**macOS and Linux (easiest):** download `get-learnos.sh` from this repo and run `sh get-learnos.sh`.

**Any computer, with git:**

```bash
git clone https://github.com/mettanaveen/learnos.git
cd learnos
npm install
npm start
```

The app opens at <http://localhost:8787>.

**Update:** close learnos, download the same installer file again, run it and answer `y`. It replaces the program and keeps your courses, notes, settings and keys. The version you had stays in the folder `previous-version` until the next update. If you used git, run `git pull` instead and start it again.

## Add your AI key

The first screen asks for a key and checks that it works. You can add or replace keys later in **Settings**. You need one of these:

| Provider | Where to get a key |
|---|---|
| Google Gemini | [aistudio.google.com](https://aistudio.google.com) |
| OpenRouter | [openrouter.ai](https://openrouter.ai) |
| NVIDIA | [build.nvidia.com](https://build.nvidia.com) |
| Groq | [console.groq.com](https://console.groq.com) |
| Any OpenAI-compatible service | Choose "Another provider" |

Keys are saved on your computer and sent only to the provider they belong to. Run `npm run doctor` any time for a plain check of your setup.

## Privacy

Your courses, notes and progress are saved in your browser, with a copy in the `data` folder on your own computer. The text of files you upload stays in the browser. There is no account. **Settings → Erase all my data** removes all of it.

To write lessons and check answers, learnos sends your topic, answers, questions and parts of any material you add to the AI provider you choose, or to your next saved provider if that one fails. Short search phrases also go to the services that find sources. Some free AI plans may use your text to improve their products, so do not enter private details. **Settings → What was sent** lists the last 500 AI and web search calls: when, which service and how much, not the words.

## Licence and bugs

MIT, see [LICENSE](LICENSE). Credits for bundled code are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Found a bug? Open an issue: <https://github.com/mettanaveen/learnos/issues>.
