# Minecraft Server Companion

A web-based dashboard for monitoring and managing a Minecraft (Paper) server remotely via RCON.

Built with Claude Code under my direction. See [How I work with Claude Code](#how-i-work-with-claude-code).

I was always interested in running Minecraft servers as a teenager. I managed a
server for 10 to 15 players, and it meant I had to sit at the PC with a console
open. This was pretty inconvenient because I had to be home to manage it — I
might be out hanging out with my friends or getting dinner with my family, and I
remember times when I wanted to do both but couldn't. So I made a companion app
that lets me manage the server from anywhere. This project also helped me
practice full-stack design.

## Status

✅ Complete — the MVP scope in [`docs/PRD.md`](docs/PRD.md) is done, and every
endpoint that talks to Minecraft was verified against a live Paper server.

## Demo

**Dashboard** — whether the server is up, and who is connected. It asks the server
every ten seconds, so when the server comes back it turns green on its own. Nothing
below was clicked; the cursor does not move.

![The dashboard turning green by itself once the restarted server answers again](docs/images/dashboard.gif)

**The stop button takes two steps.** So does removing a whitelist entry. The
Console is the exception: it sends what you type, so `stop` typed there runs
immediately, with no confirmation.

![The stop button, asking for confirmation](docs/images/dashboard-two-step.png)

**Console** — any command RCON accepts, with Minecraft's `§` colour codes rendered as colour.

![Console showing the reply to the help command](docs/images/console.png)

**Whitelist** — list, add, remove. Removing asks first, the same way stopping does.

![Whitelist, asking to confirm a removal](docs/images/whitelist.png)

**Logs** — the last 500 lines of `latest.log`, polled every 5 seconds.

![Log viewer](docs/images/logs.png)

## Why there is no live URL

I chose not to deploy this publicly: there is no HTTPS, so the password would
cross the network in plain text, and logging in to this back end is full control
of the Minecraft server. So it runs locally. There is a
[recorded walkthrough](https://youtu.be/STs8S6lfzRQ) instead — the reasoning is
in [`docs/PRD.md`](docs/PRD.md).

## Features

- Authentication with a single shared password
- Login limit: 5 failures from one address locks it for up to 15 minutes
- Tokens expire after 12 hours, and logging out discards them on the server
- Server online/offline status and the connected players list
- Stop the server, behind a confirmation step
- Console — send any RCON command and read the reply, with no confirmation step (including `stop`)
- Whitelist management: list, add, remove
- Log viewer

## Tech Stack

- **Frontend**: React, Vite, React Router
- **Backend**: Node.js, Express
- **Protocol**: RCON (Minecraft Paper server)

## Setup

### Prerequisites

- **Node.js 20 or newer.** The start script uses `node --env-file`, which older
  versions do not support. Developed on v24.19.0.
- **A Paper (or Spigot/Vanilla) Minecraft server with RCON enabled.** In its
  `server.properties`:

  ```
  enable-rcon=true
  rcon.port=25575
  rcon.password=<something>
  ```

  RCON only takes effect after the Minecraft server restarts.

### Install

`client/` and `server/` have separate dependencies, so both need installing.

```bash
cd server
npm install
```

```bash
cd client
npm install
```

### Configure

Both sides read a `.env`, and neither is committed.

#### `server/.env`

Copy `server/.env.example` and fill in all seven keys:

| Key | Where it comes from |
| --- | --- |
| `PORT` | Port for this back end. `3001` if you have no reason to change it |
| `RCON_HOST` | Host running the Minecraft server — `localhost` if it is the same machine |
| `RCON_PORT` | `rcon.port` from the Minecraft server's `server.properties` |
| `RCON_PASSWORD` | `rcon.password` from that same file |
| `DASHBOARD_PASSWORD` | Your own choice — the password for logging into this dashboard |
| `MINECRAFT_LOG_PATH` | Full path to the Minecraft server's `latest.log`, including the filename — typically `<server directory>/logs/latest.log` |
| `CORS_ALLOWED_ORIGIN` | Where the front end is served from — `http://localhost:5173` for the Vite dev server |

#### `client/.env`

Copy `client/.env.example` and fill in the one key:

| Key | Where it comes from |
| --- | --- |
| `VITE_API_BASE_URL` | Where the back end listens — `http://localhost:3001` by default |

**`DASHBOARD_PASSWORD` and `RCON_PASSWORD` are deliberately separate, and the
RCON one must never reach a browser** — anyone holding it can connect straight to
the RCON port and issue `stop`, bypassing this dashboard and its confirmation
step entirely.

`.env` is gitignored and must stay that way. `.env.example` carries key names
only, never values. Why these keys are shaped the way they are is in
[`docs/API.md`](docs/API.md#configuration).

### Run

Two processes, one per half. Both stay running.

```bash
cd server
npm start
```

```bash
cd client
npm run dev
```

The back end refuses to start if `DASHBOARD_PASSWORD` is empty. It listens on
`PORT` (default `3001`). Check that it is up:

```bash
curl http://localhost:3001/api/health
```

The front end is served at `http://localhost:5173`. It needs the back end to be
running for anything past the Login screen; the back end itself starts fine
without the Minecraft server.

Both processes read their `.env` once at startup, so editing either file means
restarting that process.

## Tests

```bash
cd server
npm test
```

The tests use Node's built-in runner and cover authentication: the attempt
limit, token expiry, logout, the routes that must reject a request without a
token, and the empty-password refusal. They do not cover the RCON reply parsing,
the log reader, or the React screens. CI runs them, plus the client lint and
build, on every pull request.

Limits of the login protection: the failure counts are in memory, so a restart
clears them; an attacker who changes addresses gets new attempts; and behind a
reverse proxy every visitor would share one address.

## How I work with Claude Code

This project was built with Claude Code, working from the rules in [`CLAUDE.md`](CLAUDE.md), which it reads at the start of every session.

- **Credentials:** "Never write credentials into this repo." Only `.env.example` files are tracked, with key names and no values.
- **Confirmation:** "Destructive commands need explicit confirmation." Stopping the server and removing a whitelist entry each take two steps.
- **Scope:** "Don't write whole features unprompted." Claude proposes an approach and waits for my agreement before it writes code.
- **Untrusted text:** server output is rendered "as React elements, never `dangerouslySetInnerHTML`".
- **Commits:** "The developer writes the commit message." Claude supplies notes; a `Co-Authored-By` trailer is meant to mark commits whose code or prose came from Claude.
- **Exception:** for the 2026-12 authentication hardening, I approved the behaviour and Claude Code chose the structure and names and wrote the code and tests.
- **Not here:** hooks and custom commands.

## Documentation

- [`docs/API.md`](docs/API.md) — the HTTP contract, endpoint by endpoint, and
  why each status code and payload key was chosen.
- [`docs/PRD.md`](docs/PRD.md) — scope, screens, structure, and the reasoning
  behind each technical decision.
