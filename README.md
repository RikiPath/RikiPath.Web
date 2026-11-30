# RikiPath.Web

React 19 and Vite frontend for RikiPath. The app serves public pages and the Learner, Mentor, Content Author, and Admin workspaces.

## Local development

1. Install Node.js 22 and run `npm ci` in this directory.
2. Copy `.env.example` to a local, untracked `.env` and set `VITE_BACKEND_TARGET` to the local Backend URL if it differs from `http://localhost:5265`.
3. Run `npm run dev` and open `http://localhost:5173`.

Vite proxies `/api` and `/hubs` to `VITE_BACKEND_TARGET`. Keep credentials out of tracked files. A separate deployment can set `VITE_API_BASE` to its approved API URL.

## Quality checks

Run `npm run lint`, `npm run build`, `npm run check:ui`, and `node scripts/check-locales.mjs --strict`. Inspect affected screens in the browser when an appropriate environment is available. This repository does not maintain automated test files.

UI, motion, product terminology, and VI/JA localization standards live in [docs/standards/](docs/standards/). The precedence and change control rules are in [the standards index](docs/standards/README.md).
