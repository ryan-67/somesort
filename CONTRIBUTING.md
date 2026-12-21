# Contributing

Thanks for looking at somesort.

## Setup

```bash
npm install
npm test
npm run build:ui
npm run dev
```

`npm run build:ui` builds the window. `npm run dev` then starts the local server and prints a URL. If the window has not been built, the server says so. `npm start` builds the desktop app and opens it.

## What to keep in mind

- Use only official provider interfaces. Do not scrape or automate consumer websites.
- Keep credentials on the user's machine. Never commit tokens, cookies, or personal data.
- Show usage only when it was measured. Do not invent a remaining quota.
- Side effects stay behind the approval gate.
- Label demo behavior as demo.

## Pull requests

Keep changes small and include tests when you touch handoff, the shared workspace, usage accounting, or approvals.
