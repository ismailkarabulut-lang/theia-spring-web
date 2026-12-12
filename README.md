# Theia Kokpit

The desktop half of Theia — a local-first cockpit that watches the machine, draws the project as a
graph, and hosts the services the phone talks to.

Node · Express · TypeScript + Vite · optional Electron shell · ~1k lines of server, ~4.8k lines of
TypeScript source, ~4.5k lines of hand-written dashboard HTML.

## What it does

- **3D map** (`public/harita3d.html`) — nodes and edges for the project, drag positions stored in
  `data/harita-konumlar.json`, tree layout rooted at the person, desktop and phone as the two arms.
- **System telemetry** — CPU, memory, disks, services and timers at a glance.
- **Session history** — reads the assistant's own database and shows what was asked and answered.
- **Persona** — a single editable JSON drives tone and instructions for every surface.
- **Scene data** — `/sahne-veri.json` and `/sahne-bag.json` expose the graph to renderers; an
  screensaver and a hardware screen ride on the same data.
- **Speech bridges** — `/api/tts` and `/api/stt` proxy a local voice server, so the phone gets real
  speech in and out without a cloud round trip.
- **Advisor queue** — `/api/danisan` keeps a rolling decision log (`data/danisan-gecmis.jsonl`).
  The model is `DANISAN_MODEL`: `deepseek-chat` (DeepSeek) or `grok-4.7` (xAI, `api.x.ai`, same
  OpenAI-compatible shape).

## Endpoints

```
GET  /api/persona          persona JSON the assistant runs on
GET  /api/sistem           machine telemetry
GET  /api/oturumlar        session list          /api/oturum/:id  one session
POST /api/sohbet           chat turn
GET  /api/harita/konumlar  3D map positions      POST …  save      POST …/sifirla  reset
GET  /sahne-veri.json      graph nodes           /sahne-bag.json  graph edges
POST /api/tts  /api/stt    voice bridges
POST /api/danisan          advisor turn
```

## Run

```bash
npm install
node server.js          # http://127.0.0.1:8791
```

Development UI: `npm run dev` (Vite, port 3000). Optional desktop shell: `npm run electron`.

The server binds to loopback on purpose — it is meant to be reached over a private network, not the
open internet. Copy `.env.example` to `.env` for keys; `.env` is git-ignored.

## Status

Personal project, under active change. No build step is required for the dashboards: they are plain
HTML reading the JSON endpoints above.

MIT licensed.
