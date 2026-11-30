# Postbox

A self-hosted, lightweight, open-source alternative to Postman. Run it as a Docker web app on your LAN,
or use the Windows desktop app or portable edition for a local app. Requests, scripts and collection runs
execute on the machine running Postbox, so VPN-connected Windows users can reach services from their PC.

![Postbox: a request with its JSON response, collection sidebar and environment selector](docs/screenshots/request-response.png)

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/runner-results.png" alt="Collection runner with CSV iteration data and per-request results"></td>
    <td width="50%"><img src="docs/screenshots/light-theme.png" alt="Light theme with a teal accent color"></td>
  </tr>
  <tr>
    <td align="center"><sub>Data-driven collection runs</sub></td>
    <td align="center"><sub>Light theme and any accent color</sub></td>
  </tr>
</table>

## Contents

- [Features](#features)
- [Quick start (Docker)](#quick-start-docker)
- [Windows desktop app](#windows-desktop-app)
- [Portable Windows edition](#portable-windows-edition)
- [Usage guide](#usage-guide)
  1. [Send your first request](#1-send-your-first-request)
  2. [Collections, folders and inheritance](#2-collections-folders-and-inheritance)
  3. [Environments and variables](#3-environments-and-variables)
  4. [Scripts and tests](#4-scripts-and-tests)
  5. [Run a collection with iteration data](#5-run-a-collection-with-iteration-data)
  6. [Import, export and code snippets](#6-import-export-and-code-snippets)
  7. [Command palette and keyboard shortcuts](#7-command-palette-and-keyboard-shortcuts)
  8. [Customize Postbox](#8-customize-postbox)
  9. [Command-line runner](#9-command-line-runner)
  10. [Connect Claude Code and other MCP clients](#mcp-server-apimcp)
- [Development](#development)
- [Configuration](#configuration)
- [Running behind a reverse proxy](#running-behind-a-reverse-proxy)
- [Roadmap](#roadmap)

## Features

- **Request builder**: every method; params, headers and body (raw JSON/XML/text/HTML/JS, form-data with file upload,
  urlencoded, binary, GraphQL); auth (Bearer, Basic, API key, Digest, NTLMv2, OAuth 1.0 (HMAC/RSA/PLAINTEXT in header, query or body),
  OAuth 2.0 client-credentials/password/authorization code with PKCE (browser sign-in)/manual, Hawk, Akamai EdgeGrid,
  AWS Signature V4 with session tokens, header or presigned-URL mode, and re-signing on same-origin redirects,
  Atlassian ASAP JWTs signed with RS/PS/ES keys; see [Authentication Guide](docs/authentication.md));
  per-request settings (timeout, redirects, SSL verify, cookie jar). Multi-tab editing with unsaved-draft persistence.
- **WebSockets**: enter a `ws://` or `wss://` URL and **Connect** to open a live session with the request's headers and
  auth. Send text or base64 binary frames, see a timestamped log of both directions, then disconnect or reconnect.
  Secrets are redacted and host policy applies. Automation: `POST /api/ws` (NDJSON events), `/api/ws/{id}/send` and `/api/ws/{id}/close`.
- **Socket.IO**: turn on **Socket.IO connection** in a request's Settings (namespace, path, ack timeout), then **Connect**.
  Emit named events with JSON arguments, optionally waiting for an acknowledgement (timeouts are reported). Saved
  listeners filter incoming events. Works with Socket.IO v3/v4 servers over WebSocket. Automation: `POST /api/socketio`,
  `/api/socketio/{id}/emit` and `/api/socketio/{id}/close`.
- **MQTT**: enter an `mqtt://` or `mqtts://` broker URL and **Connect** (Basic auth supplies the username and password).
  Subscriptions (topic filters with QoS) and the connection profile (client ID, MQTT 3.1.1/5, clean session,
  keepalive) are saved on the request. Publish text or binary with QoS and retain, and see a timestamped history.
  Automation: `POST /api/mqtt`, then `/api/mqtt/{id}/publish`, `/subscribe`, `/unsubscribe` and `/close`.
- **gRPC**: enter a `grpc://` or `grpcs://` URL, add `.proto` files or use server reflection, pick a method and **Invoke**
  (unary and all three streaming kinds, with interactive sends).
  Definitions come from supplied `.proto` files or server reflection.
  Automation: `POST /api/grpc`, `/api/grpc/describe` and `/api/grpc/reflect`; see [docs/grpc.md](docs/grpc.md).
- **Server-sent events**: **Stream** opens the request as an event stream and shows events live (event, id, data),
  reconnecting with `Last-Event-ID` and the server's `retry` delay. Variables, auth, inherited headers and host policy
  apply; scripts do not run. Up to 1000 events by default; secrets are redacted. Also available as `POST /api/sse` (NDJSON).
- **Collections**: nested folders, drag & drop, rename, duplicate, search. Auth, headers and scripts set on a collection or folder are inherited by everything inside.
- **Scripts**: sandboxed (QuickJS/WASM, with memory and time limits) Postman-compatible `pm.*` API: variables, `pm.request`,
  `pm.response`, `pm.test`, `pm.expect` (chai-style), `pm.sendRequest`, `setNextRequest`. Includes a console panel.
- **Variables**: global, collection, environment, iteration-data and local scopes, with Postman precedence. Supports `{{var}}` highlighting
  and autocomplete, dynamic variables (`{{$guid}}`, `{{$timestamp}}`, `{{$randomInt}}`, …) and masked secrets.
- **Collection runner**: CSV/JSON/XLSX iteration data with an editable grid (edit cells, delete rows/columns, trim,
  dedupe, filter). Options for iterations, delay and stop-on-failure. Live results, export to JSON, JUnit and HTML.
  Runs can also be scheduled with cron expressions.
- **Response viewer**: status, timing breakdown (DNS/TCP/TLS/TTFB/download), size, headers, cookies; Pretty/Raw/Preview with folding and search;
  test results; save as example.
- **Import/export**: Postman v2.0/v2.1/v3 collections and environments, OpenAPI 3 and Swagger 2 (from a file, pasted text or a URL), and cURL
  (paste one into the URL bar). Code snippets for cURL, fetch, Python and PowerShell.
- **Settings**: a searchable Settings page for theme, accent color, fonts, density, layout, editor behaviour and
  defaults for new requests, responses, tabs, the console and the runner. Administrators also set instance-wide
  **Request execution** defaults: headers added to every request, the User-Agent, automatic `Accept` headers and
  script time and memory limits.
- **MCP server (`/api/mcp`)**: Streamable HTTP Model Context Protocol endpoint so Claude Code, Open WebUI, Cursor and other MCP clients can inspect workspaces, create/edit collections, folders, environments and requests, execute single requests, run collections with iteration data, and import/export specs.
- **Command-line runner**: `postbox-cli run` runs Postman collections headlessly with the same engine (Newman-style).
- History, cookie manager, command palette (Ctrl+K) and keyboard shortcuts (press `?` in the app).

## Quick start (Docker)

```bash
git clone https://github.com/nkskater/postbox.git
cd postbox
cp .env.example .env && chmod 600 .env   # set POSTBOX_PASSWORD / POSTBOX_TOKEN here
docker compose up -d --build
# open http://<server-ip>:3000
```

Data lives in the `postbox-data` volume (`/data/postbox.db`). To use a bind mount instead, replace the volume with
`./data:/data` and make the directory writable by UID 1001.

Compose forwards the runtime settings in `.env.example` from `.env` or your shell (shell values win).
It fixes `DATABASE_PATH` to `/data/postbox.db` and the internal `PORT` to `3000`; use `POSTBOX_PORT` for the host port.
Vault key file paths are inside the container: add a separate persistent directory mount for
`POSTBOX_VAULT_KEY_FILE` if the key should live outside `postbox-data`. Do not commit `.env` or share
`docker compose config` output containing credentials. Configuration forwarding is checked by `npm test`.

CI builds the image on every pull request and runs `scripts/container-smoke.sh` against it: the container must
become healthy by its own `HEALTHCHECK` on a fresh volume with `POSTBOX_TOKEN` set, reject unauthenticated API
calls, execute a request with a test script, run `postbox-cli`, run as UID 1001 with its database in `/data`, and
keep its data across a restart. `docker compose config` is validated in the same job. Pushes to `main` and version
tags publish a multi-platform image (`linux/amd64`, `linux/arm64`) to `ghcr.io/nkskater/postbox`. You can run the
same smoke test locally with `docker build -t postbox:smoke . && scripts/container-smoke.sh` (needs `curl`, `jq`
and Node.js).

## Windows desktop app

Postbox Desktop installs Postbox as a regular Windows app with its own window, Start menu entry and uninstaller.
Download `Postbox-Desktop-windows-x64-setup.exe` from the
[latest GitHub release](https://github.com/nkskater/postbox/releases/latest) and run it. The installer is per-user:
it needs no administrator rights and installs to `%LOCALAPPDATA%\Postbox Desktop`. Data lives in
`%LOCALAPPDATA%\Postbox` and is kept on upgrade and uninstall. The installer is not code-signed yet, so SmartScreen
may ask you to confirm with **More info → Run anyway**.

See the [Windows desktop guide](docs/windows-desktop.md) for settings, silent install, moving data from the portable
edition or Docker, and troubleshooting. The portable edition below remains available for PCs where you cannot run
an installer.

## Portable Windows edition

The portable x64 bundle runs on Windows 10/11 without an installer or administrator rights. Download
`Postbox-windows-x64.zip` from the [latest GitHub release](https://github.com/nkskater/postbox/releases/latest),
extract it, and double-click **Postbox.cmd**. Postbox opens in your browser at `http://127.0.0.1:47392/`;
keep the console window open while using it. If that port is unavailable, Postbox selects another free local port.
It binds only to loopback, so it does not expose the app to your network or require a Windows Firewall rule.

To run it like a desktop app instead, double-click **Postbox App.vbs**: Postbox opens in its own window (no tabs,
address bar or console window) using Microsoft Edge or Google Chrome, and closing the window stops the app.
`Postbox.cmd --window` does the same with a console window, which is also the fallback where scripts are blocked.

The bundle includes its Node.js runtime and SQLite native module. By default, the `Data` folder beside
`Postbox.cmd` stores the database and daily backups. Keep this folder when updating: replace the `app` and
`runtime` folders and launcher files from the new zip, leaving `Data` in place. For a data directory outside
the extracted bundle, create `Settings.cmd` beside `Postbox.cmd`, for example:

```bat
set "DATA_DIR=%LOCALAPPDATA%\Postbox"
set BACKUP_KEEP=30
```

`Settings.cmd` can also set `DATABASE_PATH`, `PORT`, `NO_BROWSER=1`, `POSTBOX_PASSWORD`, and `POSTBOX_TOKEN`.
The launchers use the Windows system certificate store for HTTPS, which can help when accessing services through
a corporate VPN. Requests originate from the Windows PC, using its active network and VPN connection.

Use **Postbox CLI.cmd** to run a collection from Command Prompt or PowerShell, for example:

```bat
"Postbox CLI.cmd" run collection.json -e environment.json --bail
```

Run **Create desktop shortcut.cmd** to add app-window shortcuts to the Desktop and Start menu. For screenshots and more
details, see the [Windows edition guide](windows/READ%20ME.txt). Developers can build the bundle on a supported
build host with `npm run build:windows`; this writes `dist/Postbox-windows-x64.zip`. The hosted Windows package
workflow also attaches the zip to tagged GitHub releases.

> **Try the demo.** Everything in the guide below uses the files in [`docs/demo/`](docs/demo): a collection for the
> free [JSONPlaceholder](https://jsonplaceholder.typicode.com) API, a matching environment and a CSV of test data.
> Import the collection and environment with **Import → File**, then pick **JSONPlaceholder** in the environment
> selector at the top right.

## Usage guide

### 1. Send your first request

1. Press **Alt+T** (or the **+** next to your tabs) to open a new request.
2. Pick a method and type a URL. Query parameters typed in the URL appear in the **Params** tab, and edits there update the URL.
3. Add **Headers**, an **Authorization** method and a **Body** if you need them. For JSON, choose **Body → raw → JSON**;
   **Beautify** formats it. See the [Authentication Guide](docs/authentication.md) for details on supported schemes and inheritance.
4. Press **Send** (or **Ctrl+Enter**). Save the request into a collection with **Ctrl+S**.

![A POST request with a JSON body that uses dynamic variables](docs/screenshots/request-body.png)

The response panel shows the status, time and size. Click **Time** for a breakdown of where the time went (DNS,
TCP, TLS, waiting for the first byte, download). Click **Size** to see header and body sizes. **Pretty** formats JSON and XML
with folding; press **Ctrl+F** inside the body to search. **Preview** renders HTML, images and PDFs. **Save as example**
stores the response with the request.

![Response timing breakdown](docs/screenshots/timing.png)

The **Request** tab in the response panel shows exactly what was sent after variables, inherited headers and auth were applied.
Secret values are redacted.

### 2. Collections, folders and inheritance

Collections group requests into folders. Create one with **+** in the sidebar or import one. Each row has a **Run**
button and a **⋯** menu (add request or folder, rename, duplicate, export, delete). Drag rows to reorder them or move them
between folders.

**Edit collection** (or **Edit folder**) opens settings that everything inside inherits:

- **Authorization**: requests set to _Inherit auth from parent_ use the nearest folder's or the collection's auth.
- **Headers**: added to every request inside, unless the request sets a header with the same name.
- **Pre-request / Post-response scripts**: run before or after every request inside, outermost first.
- **Variables** (collections only): collection variables.

![Collection settings: bearer auth inherited by every request](docs/screenshots/collection-auth.png)

### 3. Environments and variables

Use `{{name}}` anywhere: URL, params, headers, body, auth fields and scripts. Postbox highlights variables as you
type: **green** when defined and **red** when not. Hover over one to see its current value and where it comes from.
Type `{{` to get autocomplete.

![Variable highlighting with a hover tooltip and an undefined variable in red](docs/screenshots/variables.png)

Variables come from these scopes, highest priority first:

| Scope          | Where to edit it                                                            |
| -------------- | --------------------------------------------------------------------------- |
| Local          | `pm.variables.set()` in scripts (lasts one request or one runner iteration) |
| Iteration data | A row of the runner's CSV/JSON/XLSX file                                    |
| Environment    | **Environments** in the sidebar; choose the active one at the top right     |
| Collection     | **Edit collection → Variables**                                             |
| Global         | **Environments → Globals**                                                  |

Mark sensitive values as **secret**. They are masked in the UI (use the eye button to reveal one) and
redacted from logs, history and the **Request** tab. The 👁 button in the top bar shows every variable in scope.

![Environment editor with a masked secret](docs/screenshots/environment.png)

Dynamic variables produce a new value on each use: `{{$guid}}`, `{{$timestamp}}`, `{{$isoTimestamp}}`,
`{{$randomInt}}`, `{{$randomEmail}}`, `{{$randomFirstName}}` and more.

Request contracts can declare typed parameters, required fields, enums, bounds and JSON body schemas. The **Contract** tab validates drafts and saved examples without sending requests; HTTP execution adds contract checks to test results. See [request contracts](docs/request-contracts.md).

Collections also have a **Documentation** tab for searchable previews and owner-managed private/public read-only snapshots. See [collection documentation](docs/collection-documentation.md) for sharing, revocation, imports and custom hostnames.

The **Catalog** rail discovers permitted versioned APIs across workspaces. Owners publish sanitized collections with tags, owner labels and private/team/public visibility; consumers browse versions and import independent forks. See [API catalog](docs/api-catalog.md).

The catalog can download deterministic, version-pinned **TypeScript/npm** and **Python** client packages with runtime auth/error/pagination hooks. The local `postbox sdk generate` command also accepts collection and OpenAPI files. See [client SDKs](docs/client-sdks.md).

### 4. Scripts and tests

**Pre-request Script** runs before the request is sent and can change it or set variables. **Post-response Script** runs
afterwards with access to `pm.response`. The Postman `pm.*` API is supported, including `pm.test`, chai-style
`pm.expect`, `pm.sendRequest`, `pm.environment` / `pm.collectionVariables` / `pm.globals` / `pm.variables`,
`pm.iterationData` and `pm.execution.setNextRequest`. Click a **snippet** on the right to insert common code.

![Post-response script with tests and the snippet list](docs/screenshots/scripts.png)

Results appear in the response panel's **Test Results** tab. `console.log()` output appears in the **Console**
(**Ctrl+`**), together with a log line for every request sent.

![Test results](docs/screenshots/test-results.png)

![Console with script output and network log](docs/screenshots/console.png)

Scripts run in an isolated sandbox with no access to the server's files or network, except through `pm.sendRequest`.
They have time and memory limits, set under Settings → Request execution (default 5 s and 32 MB). Setting
`SCRIPT_TIMEOUT_MS` or `SCRIPT_MEMORY_MB` pins the value; out-of-range values are clamped to 60 s and 512 MB.

Collection runs from the UI, REST API, MCP and schedules share one admission queue: at most
**Concurrent collection runs** execute at once and up to **Queued collection runs** wait in order (shown as
"Queued #N" in the Runner, where Stop removes them). When the queue is full new runs are
rejected with HTTP 429 and scheduled ticks are skipped. The queue is per server process.

### 5. Run a collection with iteration data

Click **Run** on a collection or folder to open the runner. Choose which requests to include, the environment,
iterations, delay and whether to stop on the first failure.

To run the same requests for many inputs, add **Iteration data** (CSV, JSON or XLSX). Each row is one iteration,
and each column becomes a variable for that iteration: a column `userId` is available as `{{userId}}` and
`pm.iterationData.get("userId")`. CSV files are checked on load: a row with more fields than the header,
malformed quotes, or duplicate or missing headers over data are rejected with the row and column at fault, so no
value is silently dropped. Short rows are padded with empty cells and reported as a warning. The CLI and MCP server
apply the same checks. Before running, you can clean the data in the grid:

- edit cells, add or delete rows and columns, and double-click a header to rename it;
- **Trim** whitespace, **Dedupe** rows, **Drop empty** rows;
- **Filter** with free text or `column=value`, `column!=value`, `column~=part`. Only matching rows are run.

![Runner with the demo CSV loaded into the data grid](docs/screenshots/runner-data.png)

Results stream in live. Filter by **passed** or **failed** and expand a row to see each assertion and the response body.
Use **Mocks** in the sidebar to serve saved collection examples through private or explicitly public mock endpoints. See the [mock server guide](docs/mock-servers.md) for matching, keys, logs and automation.

Save iteration data in the **Datasets** sidebar to reuse it across runs and schedules,
with immutable versions, variable previews and explicit secret columns. See the
[saved datasets guide](docs/saved-datasets.md) for UI, REST and MCP usage.

Export a report as **HTML**, **JSON** or **JUnit XML** (for CI dashboards). Past runs are listed in the runner, and
**Schedules** run a collection on a cron schedule. In the demo, the last CSV row deliberately has the wrong name, so one
assertion fails:

![Runner results filtered to the failing assertion](docs/screenshots/runner-results.png)

### 6. Import, export and code snippets

**Import** (top bar or sidebar) accepts Postman v2.0/v2.1/v3 collections and environments, OpenAPI 3 / Swagger 2 (JSON or
YAML) from a file, pasted text or a URL. It also accepts **cURL** commands. You can also paste a cURL command straight into a request's URL bar.

Migrations from other clients are also detected: HAR recordings, Hoppscotch, Thunder Client and **Insomnia** (v4 JSON/YAML
exports and v5 collection YAML). For Insomnia, the base environment becomes collection variables and each
sub-environment becomes an environment; folder environments become folder pre-request scripts. Template tags such as
`{% uuid %}` are left as text, scripts are imported commented out, and file bodies must be reselected. Every skipped
item is listed in the import warnings. These exports contain credentials, so **Include credentials** must be ticked.

![Import dialog with a pasted cURL command](docs/screenshots/import.png)

Export a collection from its **⋯** menu (Postman v2.1 or v3, see [docs/postman-v3.md](docs/postman-v3.md)) and an environment from the Environments list. Secret values are
left out of exports. **Code** next to **Save** generates the request as cURL, JavaScript `fetch`, Python `requests` or
PowerShell, with variables resolved or left as `{{placeholders}}`.

![Code snippet generator showing Python](docs/screenshots/code-snippet.png)

### 7. Command palette and keyboard shortcuts

**Ctrl+K** opens the command palette. Search requests, collections and environments, start a run, or jump to any setting.

![Command palette](docs/screenshots/command-palette.png)

| Shortcut          | Action                              |
| ----------------- | ----------------------------------- |
| Ctrl/⌘ + Enter    | Send request                        |
| Ctrl/⌘ + S        | Save request / folder / environment |
| Ctrl/⌘ + K        | Command palette                     |
| Ctrl/⌘ + ,        | Settings                            |
| Ctrl/⌘ + B        | Toggle sidebar                      |
| Ctrl/⌘ + `        | Toggle console                      |
| Alt + T / Alt + W | New tab / close tab                 |
| Alt + 1…9         | Jump to tab                         |
| Ctrl/⌘ + F        | Search inside an editor or response |
| ?                 | Show all shortcuts                  |

These are the defaults. Change them under **Settings → Keyboard shortcuts**; see [docs/keyboard-shortcuts.md](docs/keyboard-shortcuts.md).

### 8. Customize Postbox

Open **Settings** with the gear icon or **Ctrl+,**. Settings are saved on the server, so they follow you to every
browser on your network. Use the search box to find any setting. Changed settings show a dot and can be reset the
individually, per section, or all at once. You can also export your settings to a file and import them elsewhere.

- **Appearance**: dark, light or system theme; accent color (presets or any custom color); background tone; true-black
  mode; interface font and size; density; corner radius; reduce motion.
- **Layout**: sidebar on the left or right, rail labels, request and response stacked or side by side.
- **Editor**: code font, size and line height, line numbers, folding, wrapping, tab size, bracket matching, variable autocomplete.
- **Dates & units, Notifications, colors**: 12/24-hour time, date format, relative or absolute times, KB/KiB/kB sizes; toast position and
  duration, an optional browser notification and chime when a long run finishes; custom HTTP method and status colors. See
  [docs/formats-notifications-colors.md](docs/formats-notifications-colors.md).
- **Requests / Responses / Tabs / Variables / Console / Collection runner**: defaults for new requests (method,
  timeout, redirects, SSL, cookies), response view and large-body threshold, preview tabs, confirmation before closing unsaved tabs,
  secret display, console limits, and runner options.
- **History & data** (administrators): how many history entries to keep per workspace (`HISTORY_LIMIT` still overrides it),
  how many days to keep them, and whether to skip history for requests that use secrets. This section also shows the database
  file and size, compacts it, clears history, cookies or run results, and makes or restores a full backup. See
  [docs/backup-and-data.md](docs/backup-and-data.md).
- **Features** (administrators): switch off optional areas this server does not need (mocks, monitors, telemetry,
  governance, workflows and more). Their tabs, API routes, MCP tools and background work go away and their data is kept. See
  [docs/features.md](docs/features.md).
- **MCP & integrations** (administrators): turn the MCP endpoint on or off, make it read-only, allow extra browser origins, and
  copy ready-made setup commands for Claude Code, Cursor and Open WebUI. See [docs/mcp-and-security.md](docs/mcp-and-security.md).
- **Security & about** (administrators): sign-in status, session length, **Sign out all sessions**, version and build.
- **Server (environment)** shows read-only settings that come from environment variables (see [Configuration](#configuration)).

![Settings: appearance and accent colors](docs/screenshots/settings.png)

### 9. Command-line runner

The Docker image includes `postbox-cli`, a Newman-style runner that uses the same engine without a server or database:

```bash
docker compose run --rm -v "$PWD/docs/demo:/work" postbox \
  postbox-cli run /work/jsonplaceholder.postman_collection.json \
    -e /work/jsonplaceholder.postman_environment.json \
    -d /work/users.csv \
    --reporters cli,junit --reporter-junit-export /work/report.xml
```

Options include `-g` (globals), `-n` (iterations), `--delay`, `--bail`, `--insecure`, `--timeout` and the
`json`, `junit` and `html` reporters. The CLI does not read server settings; pass request defaults as flags:
`-H "Name: value"` (repeatable default header), `--user-agent <value>` (`""` sends none), `--no-accept-headers`,
`--script-timeout <ms>` and `--script-memory <mb>`. The exit code is non-zero when a request or assertion fails, so it can be used in CI.

The same CLI can manage a running server: `postbox profile add`, then `workspace`, `collection`, `folder`, `request`, `env`, `globals`, `mock` and `import` commands with JSON output, paging, `--yes` confirmation for deletes and stable exit codes. See [docs/cli-management.md](docs/cli-management.md).

`postbox init` sets up a test project (config, sample collection and environment) without overwriting files,
`postbox doctor` checks it, `postbox describe` prints every command and option as JSON, and `postbox skills` installs
versioned agent skills into a directory you choose. See [docs/cli-projects.md](docs/cli-projects.md).

## Development

```bash
npm install
npm run dev        # http://localhost:3000, DB at ./data/postbox.db
npm test           # Vitest suites for the engine, sandbox, runner, converters, repository, settings and MCP
npm run build && npm run test:e2e   # browser smoke tests (Playwright) against the production build; first run: npx playwright-core install chromium
npm run lint && npm run typecheck
npm run db:generate  # after changing src/server/db/schema.ts
```

### Regenerating the screenshots

The images in `docs/screenshots/` are produced by `scripts/screenshots.mjs`, which imports the demo files from
`docs/demo/` into a fresh database and captures each screen with Playwright:

```bash
DATABASE_PATH=/tmp/postbox-shots.db npm run dev   # in one terminal (use a new, empty database)
npm run screenshots                               # in another; needs network access for the demo API
```

Set `BASE_URL` if the app is not on `http://localhost:3000`, and `CHROMIUM_PATH` to use a specific Chrome or
Chromium binary (otherwise run `npx playwright-core install chromium` once).

## Configuration

| Variable | Default | Description |
|---|---|---|
| `DATABASE_PATH` | `/data/postbox.db` (prod), `./data/postbox.db` (dev) | SQLite file |
| `PORT` | `3000` | HTTP port |
| `POSTBOX_PORT` | `3000` | Compose host port (container port stays 3000) |
| `POSTBOX_PASSWORD` | _(none)_ | Enables login with this password |
| `POSTBOX_TOKEN` | _(none)_ | Enables `Authorization: Bearer` access (API, MCP, automation) |
| `POSTBOX_SESSION_SECRET` | _(generated)_ | Optional explicit key for signing session cookies (otherwise derived from the env credentials, or generated and stored for accounts) |
| `POSTBOX_SESSION_DAYS` | `30` | Session lifetime |
| `POSTBOX_SNAPSHOT_DIR` | _(database folder)_ | Where the database snapshot taken before migrations is saved ([details](docs/backup-and-data.md#database-snapshots)) |
| `POSTBOX_SNAPSHOT_KEEP` | `3` | How many pre-migration snapshots to keep |
| `POSTBOX_SKIP_MIGRATION_SNAPSHOT` | _(unset)_ | `1` skips the pre-migration snapshot |
| `POSTBOX_MIGRATE_WITHOUT_SNAPSHOT` | _(unset)_ | `1` upgrades even when the pre-migration snapshot cannot be written |
| `PROXY_ALLOW_HOSTS` | _(all)_ | Comma list of hosts, `*.wildcards` or CIDRs requests may target |
| `PROXY_DENY_HOSTS` | _(none)_ | Comma list that is always blocked (wins over allow) |
| `PROXY_ALLOW_SOCKETS` | _(none)_ | Unix sockets / named pipes requests may connect to; everything else is denied |
| `SCRIPT_TIMEOUT_MS` | _(setting)_ | Pins the script time limit (100–60000 ms; otherwise set in Settings) |
| `SCRIPT_MEMORY_MB` | _(setting)_ | Pins the script memory limit (8–512 MB; otherwise set in Settings) |
| `SCRIPT_WORKERS` | _(2–4 by CPU count)_ | Worker threads that run scripts and mock handlers off the main thread (1–32); `0` runs them on the server thread |
| `RUNS_MAX_ACTIVE` | _(setting)_ | Pins how many collection runs execute at once (1–32, default 4) |
| `RUNS_MAX_QUEUED` | _(setting)_ | Pins how many runs may wait for a slot (0–500, default 20); further runs get HTTP 429 |
| `RESPONSE_MAX_BYTES` | `52428800` | Encoded response bytes are truncated at this limit; decompression exceeding the limit at any stage is rejected |
| `API_BODY_LIMIT_MB` | `25` | Largest JSON body the REST API and `/api/mcp` accept (file uploads travel inline as base64); larger bodies get `413` |
| `POSTBOX_ALLOWED_ORIGINS` | _(none)_ | Extra browser origins (comma list, e.g. `https://postbox.example.com`) allowed to send changes to the API. Browser requests that change data are otherwise accepted only from Postbox's own origin; set this when a reverse proxy rewrites the `Host` header without sending `X-Forwarded-Host` |
| `POSTBOX_TRUSTED_PROXIES` | `0` | Number of reverse proxies in front of Postbox that append to `X-Forwarded-For` (usually `1`). Sign-in throttling then uses the address the nearest trusted proxy reported; with `0` forwarding headers are ignored and the connection's address is used |
| `MCP_ALLOWED_ORIGINS` | _(none)_ | Extra browser origins allowed to call `/api/mcp` (cross-origin browser requests are rejected otherwise). Also under Settings → MCP & integrations; the variable pins the setting |
| `MCP_ENABLED` | `true` | Serve `/api/mcp`; `false` makes it refuse every request. Also a setting |
| `MCP_READ_ONLY` | `false` | Hide and block MCP tools that change data. Also a setting |
| `HISTORY_LIMIT` | `500` | History entries kept per workspace |
| `RUNS_RETENTION_DAYS` | _(setting)_ | Pins how many days finished collection runs and load tests are kept (0–3650, default 30; 0 keeps them) |
| `RUNS_MAX_PER_COLLECTION` | _(setting)_ | Pins how many finished runs, and load tests, are kept per collection or folder (0–100000, default 200; 0 sets no limit) |
| `POSTBOX_FEATURE_PRESET` | `full` | Starting feature switches: `minimal`, `team`, `api-design` or `full`; saved switches and `POSTBOX_FEATURE_<AREA>` win; see [presets](docs/features.md#presets) |
| `POSTBOX_FEATURE_<AREA>` | _(setting)_ | Pins an optional feature area on or off, for example `POSTBOX_FEATURE_MOCKS=false`; see [Switching feature areas off](docs/features.md) |
| `GATEWAY_ENABLED` | `false` | Enable the managed API/LLM/MCP gateway; requires account or recovery authentication |
| `POSTBOX_VAULT_KEY` | _(none)_ | Vault encryption key: 32 bytes as base64 or 64 hex digits; takes precedence over the key file |
| `POSTBOX_VAULT_KEY_FILE` | _(next to database)_ | Vault key file path; mount its directory separately in Docker to keep it outside the data volume |
| `POSTBOX_VAULT_PREVIOUS_KEYS` | _(none)_ | Comma-separated older vault keys for rotation |
| `POSTBOX_SMTP_HOST` | _(none)_ | Monitor notification SMTP relay; HOST and FROM are required to enable delivery |
| `POSTBOX_SMTP_PORT` | `587` (`465` with secure mode outside Compose) | SMTP port; Compose defaults to 587, so set 465 explicitly for implicit TLS |
| `POSTBOX_SMTP_FROM` | _(none)_ | Monitor notification sender address |
| `POSTBOX_SMTP_USER` | _(none)_ | Optional SMTP authentication username |
| `POSTBOX_SMTP_PASSWORD` | _(none)_ | Optional SMTP authentication password |
| `POSTBOX_SMTP_SECURE` | `false` | Implicit SMTP TLS, usually on port 465 |
| `POSTBOX_SMTP_REQUIRE_TLS` | `true` | Require STARTTLS; disable only for an intentionally plaintext local/test relay |

The container resource settings `POSTBOX_MEMORY_LIMIT`, `POSTBOX_CPU_LIMIT`, and `POSTBOX_PIDS_LIMIT` are
also in `.env.example`; see [Container resource limits](#container-resource-limits) below.

### Outbound host policy and redirects

`PROXY_ALLOW_HOSTS` and `PROXY_DENY_HOSTS` accept comma-separated ASCII hostnames
(use punycode for international names), `*.example.com` subdomain patterns, IPv4/IPv6
addresses, CIDRs, or `*`. Wildcards exclude the apex. Names ignore case and a trailing
DNS dot. An empty setting disables that list; malformed entries, empty comma-separated
entries, URLs, ports and invalid CIDR prefixes reject the policy when it is loaded.
Deny rules win, and hostnames and resolved addresses are checked at every redirect hop.

### Secrets vault

Store API keys and tokens encrypted (AES-256-GCM) with the key held outside the database and backups, reference them
as `{{vault:name}}` in requests, limit them to collections, and optionally let scripts read them with `pm.vault.get`.
Values are write-only everywhere, masked in history and results, and withheld from backups made without secrets.
Existing secret variables can be moved in with one action, and keys rotate without downtime. See
[docs/secrets-vault.md](docs/secrets-vault.md).

The [credential broker](docs/credential-broker.md) goes further: register an API once and let people, service accounts and agents call it through Postbox with an approved, revocable, consumer-bound reference, without ever holding the credential.

[Traffic capture](docs/traffic-capture.md) records the requests a client or script makes through a relay URL, with credentials removed before storage, and turns the ones you pick into requests.

[AI model requests](docs/ai-requests.md) are a request body mode for OpenAI-compatible and Anthropic endpoints: streamed text, reasoning, tool-call inspection and token usage, with tools never run by Postbox.

[Dependency graph](docs/dependency-graph.md) maps which services, specifications, collections, monitors and mocks depend on each other, answers “what is affected if this changes?”, and filters every answer by workspace access.

### Load testing

Run a collection with virtual users under a constant, ramp or spike profile and read throughput, error rate and
latency percentiles (p50 to p99) overall and per request. Thresholds such as `p95<500` or `errorRate<0.01` decide pass
or fail; results export as JSON, CSV or JUnit, and two tests can be compared. Use the **Load test** tab of a collection's
runner, `postbox load collection.json --vus 20 --duration 1m --threshold 'p95<400'` (exit code 1 when a threshold fails),
the REST API or MCP. Ceilings on users, duration and requests apply, and tests share the run queue. See
[docs/load-testing.md](docs/load-testing.md).

### Outbound proxy, custom CAs and client certificates

Administrators can route requests, SSE, WebSocket and Socket.IO through an HTTP(S) proxy (with a bypass
list), trust private CAs, and present client certificates (mTLS) per host, in **Settings → Request
execution**. A proxy resolves names itself, so the host policy can only check the name through it; see
[docs/outbound-network.md](docs/outbound-network.md) for exactly how `PROXY_ALLOW_HOSTS` and `PROXY_DENY_HOSTS`
apply, and which clients cannot use a proxy (gRPC, MQTT).

### Unix domain sockets and named pipes

A request can connect to a local Unix socket or Windows named pipe instead of TCP: set the
**Unix socket or named pipe** in the request's Settings tab (or `settings.socketPath` through the API/MCP; variables
work). The URL still provides the path, query and `Host` header, e.g. `http://localhost/v1/status`,
and auth, scripts and collection runs work as usual. Sockets are denied unless listed in
`PROXY_ALLOW_SOCKETS`: exact absolute paths, `/dir/*` for sockets directly inside a directory, or
`\\.\pipe\name`. Symlinks are resolved first, so a link cannot point at an unlisted socket such as
the Docker daemon's. When mounting a socket into the container, mount only the one you list. A
redirect to another origin leaves the socket and uses normal host policy. The CLI accepts
`--allow-socket <path>` (repeatable). Generated code snippets do not include the socket.

HTTPS-to-HTTP redirects are rejected with `EREDIRECTDOWNGRADE`, even with SSL verification
disabled. Disable redirect following to inspect the original redirect response.
Same-origin redirects retain request headers. Across origins (including a port change),
only `Accept`, `Accept-Encoding`, `Accept-Language`, `Content-Type`, `Content-Length`, and
`User-Agent` are forwarded. All other headers, including custom API keys, authorization,
explicit cookies, proxy authorization and referrers, are removed and stay removed on later
hops. Host is regenerated for the destination; applicable destination cookies are loaded
from the cookie jar. Digest credentials are never reused across origins. Normal redirect
method/body rules still apply; 307/308 preserve the body, so use trusted redirect targets
and the host policy for requests carrying sensitive bodies.

### Container resource limits

The production server loads compiled route modules on first use instead of preloading
all features at startup (`experimental.preloadEntriesOnStart: false`). This reduces
idle resident memory. The first request to a route can take a little longer while
its modules load; later requests reuse them. Modules remain resident once used, so
memory grows with the features you access.

After a production build, `npm run check:memory` on Linux enforces resident memory
below 180 MB before any HTTP request and below 300 MB after health, the home page,
ten workspace list routes and a request with a test script. It uses a fresh database
and a 320 MB JavaScript heap cap; RSS includes native and WASM allocations too.
Container CI separately checks that the first workspace-tree request completes in
less than 500 ms. These are smoke-test budgets, not limits on a busy instance.

Docker Compose limits the entire running app, including the web server, request execution,
script sandboxes and collection runs. Set these Compose variables in `.env`:

| Variable               | Default | Description                                                            |
| ---------------------- | ------- | ---------------------------------------------------------------------- |
| `POSTBOX_MEMORY_LIMIT` | `1g`    | Total container memory, using Docker byte units such as `512m` or `2g` |
| `POSTBOX_CPU_LIMIT`    | `2.0`   | CPU quota in cores; fractional values such as `0.5` are supported      |
| `POSTBOX_PIDS_LIMIT`   | `256`   | Maximum total processes and threads in the container                   |

These [Compose service limits](https://docs.docker.com/reference/compose-file/services/)
apply at runtime, including `docker compose run postbox postbox-cli ...`; they do not limit image builds
or `npm run dev` on the host. `SCRIPT_MEMORY_MB` and `SCRIPT_TIMEOUT_MS` still limit each script separately.
The container budget also covers Node.js, QuickJS/WASM overhead, response bodies and concurrent runs,
so keep it above the per-script allowance and increase it for large responses or many simultaneous runs.
Reaching the memory limit can cause Docker to kill the app; reaching the CPU quota throttles it.
The PID limit includes Node.js worker threads, so setting it too low can prevent startup or scripts from running.

After editing `.env`, apply the limits with `docker compose up -d`. Check the resolved configuration with
`docker compose config --quiet` and inspect runtime use with `docker stats postbox`.

### Authentication

Administrators can add OpenID Connect and SAML 2.0 user sign-in under Profile → Manage single sign-on. See the [SSO setup and recovery guide](docs/sso.md).

Postbox is open until you turn on one of the options below. Once auth is on, the UI and every API route, including
`/api/mcp`, require it. `/api/health`, `/login` and `/api/auth/*` stay public.

**User accounts (recommended).** Open **Profile** (the person icon in the top bar) and create the administrator
account. From then on everyone signs in with a username and password, and each person creates their own API tokens
under Profile for the CLI, scripts and MCP clients (`Authorization: Bearer pbx_…`). Tokens are shown once, can expire,
and can be revoked at any time. Changing your password signs out your other sessions. In open mode, whoever reaches
Profile first can create the administrator, so do this before exposing Postbox. To control that step, set the
`POSTBOX_PASSWORD` or `POSTBOX_TOKEN` first: the first account can then only be created after signing in with them.
Each account receives a private workspace. Existing workspaces are assigned to the first administrator.
Under **Settings → Workspace sharing**, owners can add existing accounts and assign viewer, editor or owner
roles. Viewers can read/export; editors can also modify and execute requests; owners can manage membership and
delete the workspace. Administrators can access every workspace. Hidden workspaces return 404; actions disallowed
by a visible workspace's role return 403. REST and MCP enforce the same roles, including history, cookies and exports.
Scheduled runs use their creator's identity and stop when that account is disabled or loses execution access.
See [Users and sharing](#users-and-sharing) for user administration and invite links.

**Single-user mode.** Without accounts, these environment variables work as before:

- `POSTBOX_PASSWORD`: enables the `/login` page, which issues a signed, HTTP-only session cookie (default 30 days).
  Once an account exists, the password login is replaced by username and password, and old password sessions end.
- `POSTBOX_TOKEN`: accepted as `Authorization: Bearer <token>`. It keeps working after accounts exist, as an
  administrator recovery login, so keep it secret or unset it.

Put them in the git-ignored `.env` file (see `.env.example`), not in `docker-compose.yml`, which is tracked in git.
Anyone with Docker access on the host can still read them with `docker inspect`. Changing either value signs out
single-user sessions; account sessions are signed with `POSTBOX_SESSION_SECRET` or a key Postbox generates and keeps in
its database. Only run Postbox without auth on a trusted network.

Failed sign-ins are throttled. Each client address gets 10 failures per 5 minutes, and each account gets 10 per
5 minutes from any one address, so nobody else can lock you out, plus 100 per 15 minutes from all addresses together.
In single-user mode, failed `POSTBOX_PASSWORD` logins and wrong `Authorization: Bearer` values against `POSTBOX_TOKEN`
also share a budget of 100 per 15 minutes from all addresses, so switching addresses gains nothing. Login and invite
bodies are limited to 8 KB. The client address is the connection's address; `X-Forwarded-For` is ignored unless
`POSTBOX_TRUSTED_PROXIES` says how many reverse proxies sit in front of Postbox. Without that setting, every client
behind a proxy shares one address.

### Users and sharing

Administrators open **Settings → Users** to create accounts, disable or enable users, reset passwords,
promote or demote administrators, and revoke a user's sessions and API tokens. Password changes and account
management invalidate existing sessions. The last active administrator cannot be disabled or demoted.
Accounts are disabled rather than deleted, preserving history and run attribution.

Administrators can also create **service accounts** for CI and scripts. Keys can be limited to a scope (`read`, `run`, `write`, `full`), a
rate limit and an expiry, and can be rotated or revoked at any time. See [docs/service-accounts-and-keys.md](docs/service-accounts-and-keys.md).

An **audit log** records who changed workspaces, members, users, keys and settings, with no secret values, for administrators and workspace owners, with CSV/JSON export and retention. See [docs/audit-log.md](docs/audit-log.md).

Usage is metered per workspace (API calls, runs, run time, retained storage) with optional soft and hard quotas per workspace, default or account, CSV/JSON export and idempotent retries. See [docs/usage-and-quotas.md](docs/usage-and-quotas.md).

Workspace owners can send signed webhooks for run events to their own endpoints, with a durable outbox, bounded retries, a delivery log and replay. Targets follow the outbound host policy. See [docs/outbound-webhooks.md](docs/outbound-webhooks.md).

The management API is published as a versioned OpenAPI 3.1 contract (`GET /api/openapi.json`, checked in under `docs/openapi`) with a compatibility policy, error and permission rules and reusable client examples. See [docs/management-api.md](docs/management-api.md).

Owners can also create **incoming webhook listeners**: secret URLs that providers call, with signature verification (shared token, HMAC, timestamped), a configurable response, bounded request storage, optional forwarding and replay only on request. See [docs/incoming-webhooks.md](docs/incoming-webhooks.md).

![User administration](docs/screenshots/users.png)

Owners open **Settings → Workspace sharing** to add existing users and assign viewer, editor or owner roles.
Viewers read and export; editors also edit and execute; owners manage sharing and delete the workspace.
Administrators have access to every workspace. The top bar shows your signed-in account and effective workspace
role; MCP clients can inspect their identity and accessible roles with `whoami`.

![Workspace members and invite links](docs/screenshots/workspace-sharing.png)

Administrators can create account-only invite links from Users. Workspace owners can create invites that also
grant access to their workspace. Copy a newly created link and share it privately: it is displayed once,
expires after 24 hours by default (configurable from 1 to 168 hours), and can create exactly one account.
The database stores only its hash. Links can be revoked, and accepting rechecks the inviter's current permission.
Every new account receives its own private workspace. Invites never grant instance administrator privileges.

All settings marked **browser** in the registry—including appearance, layout, editors, request/response/tab,
variable display, console and runner defaults—are private to the signed-in account, including imports, exports
and resets. Settings marked **server** are instance-wide and only administrators may change them; environment
variables still override them. On upgrade, legacy shared browser preferences move to the first active
administrator; other accounts start with defaults. Open/single-user installations retain their existing shared
preferences until the initial administrator is created. Collection configuration, environment variables and
workspace history remain workspace data and follow membership roles.

Regenerate these two screenshots against a fresh throwaway instance (no external target requests):

```bash
DATABASE_PATH=/tmp/postbox-users-demo.db npm run dev -- --port 3124
# In another terminal, with Chromium installed:
SCREENSHOT_SET=users BASE_URL=http://localhost:3124 npm run screenshots
```

## Running behind a reverse proxy

Postbox is a single HTTP service. Collection runs stream progress as NDJSON, so turn off response buffering.

Runs continue saving results if the browser disconnects. A progress subscriber whose
queued events exceed 1 MiB is disconnected so a slow connection cannot accumulate
unbounded server memory. Reopen the run from history to inspect its persisted results.

**Caddy**

```
postbox.example.com {
    reverse_proxy postbox:3000 {
        flush_interval -1
    }
}
```

**nginx**

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_buffering off;          # live runner progress
    proxy_read_timeout 1h;        # long collection runs
    client_max_body_size 50m;     # file uploads / large imports
}
```

**Traefik**: route to port 3000. No special settings are needed.

## MCP Server (`/api/mcp`)

> Turn on authentication (see [Authentication](#authentication)) so MCP clients must present a token. Without auth,
> anyone who can reach Postbox can use its MCP tools (including deletes). Requests from foreign browser origins are
> always rejected.

Postbox exposes a Streamable HTTP MCP endpoint at `/api/mcp` backed by the same server-side execution engine, collection runner, variable resolver, and SQLite database as the web UI.

**Claude Code**

```bash
claude mcp add --transport http postbox http://localhost:3000/api/mcp
# with accounts: create a personal token under Profile → API tokens
claude mcp add --transport http postbox http://localhost:3000/api/mcp --header "Authorization: Bearer pbx_..."
# single-user mode:
claude mcp add --transport http postbox http://localhost:3000/api/mcp --header "Authorization: Bearer $POSTBOX_TOKEN"
```

**Cursor / MCP JSON config**

```json
{
  "mcpServers": {
    "postbox": {
      "url": "http://localhost:3000/api/mcp"
    }
  }
}
```

Ask your assistant things like _"list my Postbox collections"_, _"send the Get user request with userId 3"_ or
_"run the JSONPlaceholder Demo collection with this CSV and summarise the failures"_.

## Roadmap

See [ARCHITECTURE.md](ARCHITECTURE.md) for the design. Planned work is tracked as stories in Jira; highlights:

- [x] Optional single-user auth (`POSTBOX_PASSWORD` / `POSTBOX_TOKEN`)
- [x] User accounts with personal API tokens
- [ ] Workspace roles and sharing (owner/editor/viewer), admin user management and invites
- [x] MCP server endpoint (`/api/mcp`)
- [x] Headless CLI runner (`postbox-cli`)
- [x] Scheduled runs
- [x] GitHub Actions CI and multi-platform images on GHCR
- [x] Settings page (appearance, layout, editor and behaviour defaults)
- [x] Server-side settings: script limits, global default headers, User-Agent
- [ ] Settings: history retention, full backup/restore, notifications, locale
- [ ] Settings: outbound proxy, CA/client certificates, MCP controls, shortcut rebinding
- [x] OAuth 2.0 authorization-code + PKCE flow
- [ ] Desktop wrapper

## License

[MIT](LICENSE)

Use **Visualization** in the response panel for offline tables and SVG charts from request scripts. See the [response visualization guide](docs/response-visualizer.md).

Share pinned helpers across collections using **Packages** and `pm.require`. See the [script package guide](docs/script-packages.md) for approval, versioning and automation.

[Application tests](docs/application-tests.md) validate captured UI-test responses against collection assertions without replaying requests, with coverage and JSON/JUnit/HTML reports.

[External MCP client](docs/mcp-client.md) discovers tools, resources and prompts on Streamable HTTP servers, executes operations, and saves variable-driven calls.

[API monitoring](docs/monitoring.md) adds scheduled thresholds, retained check history, incident/recovery dashboards, and deduplicated webhook and SMTP alerts. [Private runners](docs/private-runners.md) run those monitors from inside other networks, connecting out to your server with per-runner secrets and host rules. [VS Code extension](docs/vscode-extension.md) brings collections, environments and request sending into the editor, against a server or offline.

- [API specification workspace](docs/specifications.md): versioned definitions, diagnostics, references and documentation preview.

- [Linked OpenAPI collections](docs/specification-sync.md): generation, reviewed synchronization and drift/conflict detection.

- [API governance and CI checks](docs/governance.md): versioned declarative policies, source diagnostics, exclusions and deterministic CLI reports.

- [Production telemetry](docs/telemetry.md): opt-in OTLP/HTTP JSON traces, inferred endpoints, sampled latency/error metrics and bounded retention.
- [API quality scorecards](docs/scorecards.md): weighted catalog, monitoring and governance quality with freshness, coverage and historical reports.
- [Comments and review discussions](docs/comments.md): threaded comments, @mentions, resolve/reopen and notifications on requests, collections and specifications.
- [Shared collection dependencies](docs/shared-dependencies.md): publish versioned, secret-free collections, install them in other workspaces and update with a three-way merge that keeps local edits.
- [Forks and merge requests](docs/forks-and-merge-requests.md): fork a collection, keep it current with the original, and propose changes back through review with conflict detection and owner-only script changes.
- [CLI projects and agent skills](docs/cli-projects.md): `postbox init`, `doctor`, machine-readable `describe` output and versioned agent skills that keep local edits.
- [Collections as repository files](docs/repository-format.md): a stable, secret-free file format for keeping collections in Git, with `collection pull`, `push` and `import-dir`.
- [Request authentication](docs/authentication.md): inheritance, secrets vault integration, and all supported authentication schemes.

See [the in-app assistant guide](docs/assistant.md) for Strata, Ollama and other OpenAI-compatible model servers.

- [Managed gateway](docs/gateway.md): authenticated API, LLM and MCP routing with scoped vault credentials, policies, quotas, streaming and redacted traces.
