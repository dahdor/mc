# mc

Lightweight web landing page and live status monitor for `mc.dahdor.gg`.

Built with Bun 1.5 AOT (`--compile --aot --trim`) and zero runtime dependencies: pure TCP Java SLP and UDP RakNet probes, `bun:sqlite` 24-hour history, SSR HTML with EN/ES i18n, and Server-Sent Events live updates.

## Routes

| Route            | Purpose                                                           |
| ---------------- | ----------------------------------------------------------------- |
| `/`              | Landing page with live server status pill and Discord CTA         |
| `/status`        | Live status dashboard with 48x30m 24-hour uptime strip            |
| `/status/events` | Real-time SSE stream (`event: status` on change + 25s heartbeat)  |
| `/mods`          | Unlisted (`noindex`) modpack download page (`.mrpack` & `.zip`)   |
| `/mods/files/*`  | Safe static fallback for modpack downloads when `MODS_DIR` is set |
| `/api/status`    | Sanitized JSON status snapshot                                    |
| `/healthz`       | Plain-text health check (`200 ok`)                                |
| `/favicon.svg`   | Brand favicon                                                     |

## Configuration

| Variable            | Default                     | Description                                              |
| ------------------- | --------------------------- | -------------------------------------------------------- |
| `LISTEN_HOST`       | `127.0.0.1`                 | HTTP bind address                                        |
| `LISTEN_PORT`       | `8080`                      | HTTP bind port                                           |
| `MC_HOST`           | `10.66.0.2`                 | Internal Minecraft host to probe                         |
| `MC_JAVA_PORT`      | `25565`                     | Minecraft Java TCP port                                  |
| `MC_BEDROCK_PORT`   | `19132`                     | Bedrock/Geyser UDP port                                  |
| `PROBE_INTERVAL_MS` | `10000`                     | Probe cadence in milliseconds                            |
| `PROBE_TIMEOUT_MS`  | `2500`                      | Per-probe timeout in milliseconds                        |
| `DATA_DIR`          | `./data`                    | Directory for `status.sqlite`                            |
| `DISCORD_URL`       | `https://dahdor.gg/discord` | Primary Discord invite URL                               |
| `SERVER_NAME`       | `dahdor SMP`                | Public server display name                               |
| `FALLBACK_EDITION`  | `Java 26.4.1`               | Edition label shown before first Java probe              |
| `MAX_SSE_CLIENTS`   | `256`                       | Maximum concurrent `/status/events` clients              |
| `MODS_DIR`          | _(unset)_                   | Optional directory scanned for `.mrpack`/`.zip` modpacks |

## Development

```sh
bun install
bun run dev
bun run verify
bun run build:aot
./dist/mc-linux-x64 --check
```
