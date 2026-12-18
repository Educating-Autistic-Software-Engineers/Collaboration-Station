# Collaboration Station

Collaboration Station is a website that helps neurodivergent students collaborate on Scratch coding projects. Students work together in a shared Scratch editor in real time, with video, chat, breakout rooms, task tracking and an AI helper built in.

This repository holds the static frontend (HTML/CSS/JS) and a prebuilt copy of the Scratch GUI. The frontend reaches every backend through a small, configurable API layer, so it runs against any server or database that implements the [backend contract](docs/BACKEND.md). The original backend runs on AWS (API Gateway + Lambda + DynamoDB + S3), and its Lambda source is mirrored in [`lambdas/`](lambdas/) as a reference implementation.

## Architecture

The frontend has no build step. Pages never hardcode server addresses: they call named routes, and one config file decides where each route goes.

```
 pages (index, projects, room, admin, ...) and the Scratch VM in vm/
        │  CS.api.fetch("rooms", ...)
        ▼
 js/api.js     route table: route name → service + path
        │  reads
        ▼
 js/config.js  base URLs, asset host, realtime provider, optional transport
        │
        ▼
 your backend(s): any server or database that serves docs/BACKEND.md
```

| Piece | Where it lives | What it does |
|---|---|---|
| Front-end pages | `*.html`, `js/`, `styles/` | Login, registration, project list, lobby, collaboration room, coin shop, admin |
| Room features | `js/cogs/` | Breakout rooms, messaging, video, tasks, sidebar, AI code explanations |
| Configuration | `js/config.js` | Every server address and provider setting |
| API layer | `js/api.js` | Route table, URL building, transport, asset URLs, realtime client |
| Scratch editor | `vm/` | Prebuilt bundle of [CollaborationStationGUI](https://github.com/Educating-Autistic-Software-Engineers/CollaborationStationGUI) (see [Updating the Scratch GUI](#updating-the-scratch-gui)) |
| Backend contract | `docs/BACKEND.md` | Every route, with its request and the response fields the client reads |
| Lambda source | `lambdas/` | Synced copy of the deployed AWS functions (see [Syncing Lambda functions](#syncing-lambda-functions)) |

The external services, and the setting that swaps out each one:

| Concern | Hosted EdASE deployment | Swappable via |
| --- | --- | --- |
| Accounts, projects, tasks, breakout rooms | API Gateway + Lambda + DynamoDB | `services.core` |
| Chat history | API Gateway + Lambda | `services.messages` |
| Scratch project saves, uploads, activity logs | API Gateway + Lambda + S3 | `services.scratch` |
| Uploaded assets and project thumbnails | S3 + CloudFront | `assetBaseUrl` |
| Video meetings | Amazon Chime (`js/chime-sdk.js`) | `services.video` |
| Real-time chat, presence and Scratch sync | [Ably](https://ably.com) | `realtime.createClient` |
| AI task helper | LLM behind `/task-chat` | `services.core` or a route override |

### Pages

- `index.html`: login / home
- `register.html`, `forgot-password.html`, `reset-password.html`: account flows
- `projects.html`: project selection
- `lobby.html`: pre-room lobby
- `room.html`: the collaboration room (Scratch editor + video + chat + tasks)
- `shop.html`: coin shop
- `admin.html`: admin tools

## Getting started

### Prerequisites

- A modern browser
- Node.js and npm (for `npx serve` and the VM patch script)
- A static file server, such as `npx serve` or VS Code Live Server. Opening the files directly with `file://` breaks fetch calls, `sessionStorage` and module loading.

### Run locally

```bash
git clone https://github.com/Educating-Autistic-Software-Engineers/Collaboration-Station.git
cd Collaboration-Station
npm install
npx serve .
```

Then open the URL it prints (usually `http://localhost:3000`) and go to `index.html`.

Out of the box, `js/config.js` points at the hosted EdASE backend. To use your own, see the next two sections.

## Pointing the site at your own servers

All server addresses live in one file, [`js/config.js`](js/config.js). Every page, and the Scratch VM, loads it before any other script.

### One backend for everything

```js
window.CS_CONFIG = {
  apiBaseUrl: "https://api.example.org",   // or "/api" when served from the same origin
  services: {},                            // leave empty to use apiBaseUrl for everything
  assetBaseUrl: "https://files.example.org",
  // ...
};
```

### Separate servers per service

```js
services: {
  core:     "https://core.example.org/v1",
  scratch:  "https://scratch.example.org",
  messages: "https://chat.example.org",
  video:    "https://video.example.org",
},
```

### Renaming individual routes

If your backend uses different paths, override them by route name instead of editing page code:

```js
routes: {
  rooms: "/projects",                               // path on the route's service
  "tasks.chat": "https://ai.example.org/chat",      // absolute URL
  "messages.list": { service: "core", path: "/messages" },
},
```

The full list of route names is in [`js/api.js`](js/api.js) and [`docs/BACKEND.md`](docs/BACKEND.md).

### Other settings

| Key | Purpose |
| --- | --- |
| `assetBaseUrl` | Public file host for uploaded costumes, sounds and project thumbnails (`${assetBaseUrl}/${fileName}`) |
| `siteUrl` | Base URL used in "Share" links. Blank means the current origin |
| `realtime.createClient` | Factory for a non-Ably realtime client with an Ably-compatible interface |
| `transport` | Replaces HTTP entirely (see below) |
| `debug` | Logs every API call to the console |

## Using your own database

The site never talks to a database directly. It calls the HTTP routes described in **[docs/BACKEND.md](docs/BACKEND.md)**, which lists every route with its method, its request and the response fields the client reads. To replace AWS:

1. Implement those routes in any stack (Express, FastAPI, Rails, Go, a serverless platform, ...) on top of any database (PostgreSQL, MySQL, SQLite, MongoDB, ...). The functions in [`lambdas/`](lambdas/) are the original AWS implementation of these routes; use them as a reference.
2. Serve uploaded files from any public file host and set `assetBaseUrl`.
3. Point `apiBaseUrl` (or `services`) in `js/config.js` at your server.
4. Allow CORS from the site's origin if the API is on a different domain.

You can also run without an HTTP API. Set `CS_CONFIG.transport` to a function that answers routes with a browser SDK such as Firebase or Supabase (example in [docs/BACKEND.md](docs/BACKEND.md#using-a-database-without-an-http-server)). The Scratch VM still needs the `scratch` service over HTTP.

### Third-party services and secrets

- **Ably** (realtime): create an Ably app and have your `realtime.token` route (`/ablyToken`) return a TokenRequest signed with your Ably API key. The key belongs in the backend's environment, never in frontend code.
- **Amazon Chime** (video): the `meetings.create` / `meetings.join` routes must return Chime meeting and attendee objects. To use another provider, replace `js/cogs/video_rooms.js`.
- **AI helper**: `/task-chat` receives a prompt and returns `{ response }`, so any LLM provider works.
- **Secrets**: `.env*` files and `js/agora_cloud_recording.js` are gitignored. Never commit API keys. `js/config.js` holds only public URLs.

## Using the API layer in code

Pages call routes by name rather than by URL:

```js
// GET  <core>/roomDB?user=<email>&token=<token>&roomId=12
const res = await CS.api.fetch("rooms", { query: { roomId: "12" } });

// POST <core>/tasks with the usual fetch options
await CS.api.fetch("tasks", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(task),
});

CS.api.url("scratch.images");        // resolved URL for a route
CS.assets.thumbnailUrl(projectId);   // `${assetBaseUrl}/${projectId}.png`
CS.site.url("room.html?project=12"); // share link
CS.realtime.createClient({ name });  // Ably (or custom) realtime client
```

To add an endpoint, add a route to the `ROUTES` table in `js/api.js`, document it in `docs/BACKEND.md`, and call it with `CS.api.fetch`. Don't hardcode URLs in pages.

## Updating the Scratch GUI

The `vm/` directory is build output. Don't edit it by hand.

1. Make your changes in [CollaborationStationGUI](https://github.com/Educating-Autistic-Software-Engineers/CollaborationStationGUI).
2. Build it by following that repo's instructions.
3. Replace the contents of `vm/` with the new build output.
4. Run `node scripts/patch-vm-endpoints.mjs`.

The GUI build still hardcodes the hosted endpoints. Step 4 rewrites them to `CS.api.url(...)` / `CS.assets.baseUrl()` calls and makes the `vm/*.html` pages load `../js/config.js` and `../js/api.js`, so the editor follows the same configuration as the rest of the site. It is safe to run more than once, and it exits with an error if any hardcoded endpoint is left.

## Syncing Lambda functions

The backend Lambdas are edited and deployed in AWS. To mirror their current code into this repo:

```bash
# one-time setup: AWS CLI v2, jq, unzip
aws configure            # or: export AWS_PROFILE=<profile>

scripts/sync-lambdas.sh              # every function in us-east-2
scripts/sync-lambdas.sh scratch      # only functions whose name contains "scratch"
AWS_REGION=us-east-1 scripts/sync-lambdas.sh
```

Each function is saved to `lambdas/<function-name>/`:

- `src/`: the deployed code package
- `config.json`: runtime, handler, memory, timeout, role, and layers. It also lists the **names** of the function's environment variables, but not their values.

Review `git diff lambdas/` before committing, and look for hardcoded keys in particular.

## Project structure

```
├── index.html, projects.html, room.html, admin.html, ...   pages
├── js/
│   ├── config.js        deployment configuration (edit this)
│   ├── api.js           API layer
│   ├── room.js          room page
│   ├── project.js       projects dashboard
│   ├── admin.js         admin page
│   └── cogs/            room features: messaging, video, breakouts, tasks, sidebar, AI parser
├── styles/              CSS
├── images/              static images
├── vm/                  built Scratch GUI
├── docs/BACKEND.md      backend API contract
├── lambdas/             AWS reference implementation of the backend
├── scripts/             Lambda sync and VM patch scripts
└── APITests/            manual API scripts (set CS_CORE_API_URL)
```

## Project documents

- `User Requirements Document (URD) - Collaboration Station.pdf`
