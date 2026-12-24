# Music bot

An example bot that joins a voice channel and plays audio from a URL or a search term. It calls the Veiled API and gateway directly, because `@veiled-org/js` does not support voice.

## Run it

You need Node.js 22.12 or newer, `ffmpeg` with Opus support, and `yt-dlp` on the path.

1. Run `npm ci` in this folder.
2. Create a `.env` file in this folder with `VEILED_BOT_TOKEN=<YOUR_BOT_TOKEN>`.
3. Run `npm start`.

Voice uses Veiled's custom WebRTC/SFU transport. `VeiledErelaManager` only mimics the small erela.js surface used by this sample; it is **not** Lavalink and does not accept Lavalink nodes or source plugins. Existing Discord voice adapters and vanilla Lavalink deployments cannot connect to Veiled unchanged.

## Commands

| Command | Action |
| --- | --- |
| `!join` | Join the voice channel the author is in |
| `!play <url or search>` | Play audio, or add it to the queue if a track is playing. Joins first if the bot is not in a channel |
| `!queue` | Show the queue, 3 tracks per page |
| `!skip` | Skip the current track |
| `!stop` | Stop playback and clear the queue |
| `!leave` | Stop, clear the queue, and leave the voice channel |

Other commands: `!help`, `!ping`, `!uptime`, `!botinfo`, `!time`, `!rooms`, `!laneinfo`, `!lanes`, `!members`, `!roomstats`, `!react`, `!poll`, `!pin`, `!unpin`, `!pins`, `!recent`, `!echo`, `!roll`, `!flip`, `!choose`, `!8ball`.

The bot keeps one voice session for each room. A search term becomes a YouTube search (`ytsearch1:`).

## Queue

`!play` adds a track to the queue when something is already playing, up to 50 tracks for each room. When a track ends, the next one starts. A track that fails to play is skipped.

`!queue` shows the current track and the next three tracks. The bot adds the left and right arrow reactions. Reacting changes the page, and the bot removes the reaction at once so reactions do not pile up. The queue message only updates when someone changes the page. Paging stops after 10 minutes: the bot removes its arrows and ignores later reactions on that message. Change `QUEUE_PAGINATION_TTL_MS` in `bot-voice/queuePaginator.js` to use another time. A bot restart also ends paging for older queue messages, and the bot does not remove their arrows.

Removing another user's reaction needs the **Manage Messages** permission on the bot role. Without it, paging still works, but the reactions stay until the user removes them. The bot prints one warning in its terminal in that case.

## Sources

- YouTube and other sites that `yt-dlp` supports: pass the link.
- Search terms: the bot plays the first YouTube result.
- Spotify track links: Spotify audio is protected, so the bot reads the track name and artist from the Spotify page and plays the best YouTube match. The match can differ from the original recording. Spotify albums and playlists are not supported.

`!play` sends one status embed and edits it as the track changes: Loading, then Now playing (title, length, channel), then Finished, Stopped, Replaced, or the error. A new `!play` sends a new status message and marks the old one as replaced.

## Bot layout

`bot.js` starts the bot. It reads `VEILED_BOT_TOKEN` from `.env` and connects to the gateway. All replies are embeds. If the bot role lacks the Embed Links permission, the bot sends the same text as a plain message.

| Path | Purpose |
| --- | --- |
| `bot-example/api.js` | REST client for the bot endpoints |
| `bot-example/embeds.js` | Embed builders (`info`, `success`, `failure`) |
| `bot-example/router.js` | Parses `!commands`, runs them, and turns errors into error embeds |
| `bot-example/commands/` | Commands by group: general, room, messages, fun, music, and help |

Run `!help` to list the commands. To add a command, add an entry with `name`, `description`, and `run` to a file in `bot-example/commands/`. `!help` picks it up.

## Files in `bot-voice`

| File | Purpose |
| --- | --- |
| `musicCommands.js` | Command handling and the session map |
| `playback.js` | Starts tracks, advances the queue, and updates the status embeds |
| `trackQueue.js` | Queue state |
| `queueView.js` | Builds the queue embed for a page |
| `queuePaginator.js` | Handles the arrow reactions on the queue message |
| `resolveTrack.js` | Turns Spotify links into a search query |
| `VoiceSession.js` | One voice connection: REST join, `voice:join-sfu`, `voice:produce`, RTP sending |
| `VeiledVoiceConnection.js` | Bot-facing join/play/pause/resume/leave lifecycle and fail-closed gateway handling |
| `audioSource.js` | `yt-dlp` into `ffmpeg`, then 20 ms Opus packets sent in real time |
| `oggOpus.js` | Splits the Ogg stream from `ffmpeg` into Opus packets |

## How it works

1. `!play` finds the voice channel that holds the author. It reads `GET /rooms/:roomId/lanes`, then `GET /lanes/:laneId/voice-states` for each voice lane.
2. `POST /voice/join` registers the bot's voice state.
3. The client fetches lane-scoped ICE configuration from `GET /voice/ice-servers?laneId=...` using the bot token. The response supplies STUN plus temporary TURN credentials when configured; the bot does not substitute a public STUN server if Veiled returns an invalid or empty configuration.
4. A new Socket.IO connection (bot token) sends `voice:join-sfu` with an SDP offer from `werift`. The SFU returns an answer.
5. After ICE connects, the bot sends `voice:produce`. It retries on `MID is not available for publishing`, because the SFU accepts a MID only after its DTLS handshake finishes.
6. `yt-dlp` downloads the audio and `ffmpeg` encodes it to Opus (48 kHz, stereo, 20 ms frames). The bot sends each packet as RTP every 20 ms. The timer uses the start time as its reference, so delays do not add up.
7. `!leave` sends `voice:leave-sfu`, calls `POST /voice/leave`, and closes the peer connection.

## Connection lifecycle

Bot command code should use `VeiledVoiceConnection` instead of managing `VoiceSession` directly:

```js
import { VeiledVoiceConnection } from './bot-voice/VeiledVoiceConnection.js';

const connection = new VeiledVoiceConnection({ api: apiBase, gatewayUrl, token, botUserId, lane });
await connection.join();
connection.play('https://example.test/audio');
connection.pause();
connection.resume();
await connection.leave();
```

It exposes `idle`, `connecting`, `connected`, `leaving`, `closed`, and `failed` states and emits `stateChange`, `disconnect`, and `close` events. The sample closes every active voice connection when its bot gateway disconnects. If a voice gateway disconnects, the connection stops playback and cleans up instead of automatically rejoining. The API's `/voice/leave` deletes a voice state by bot and lane without a session-generation fence, while gateway disconnect cleanup runs asynchronously and has no completion acknowledgement. Retrying immediately could let cleanup for the old session remove the new one. Create a fresh connection only after cleanup has completed; reconnect is deliberately fail-closed until the server provides session-fenced replacement and cleanup acknowledgement.

## Requirements

- Node.js 22.12 or newer
- `ffmpeg` with `libopus`, and `yt-dlp`, both on `PATH`. Run `yt-dlp -U` if YouTube playback stops working.
- `werift` and `socket.io-client`.
- The bot role needs the Connect permission in the voice channel.

## Limits

- Bots can join voice and stage channels in rooms. DM and group calls use end-to-end media encryption, which this client does not implement.
- One voice socket holds one call. The bot opens one socket for each room.
- Voice gateway recovery is fail-closed. The client does not retry automatically until session-fenced cleanup/rejoin support exists on the server.
- The queue is kept in memory. It is lost when the bot restarts.
- `player.setVolume()` and `player.seek()` fail with an unsupported-operation error. The sender receives Opus packets that FFmpeg has already encoded, so storing a new volume value would not change what listeners hear. The current yt-dlp-to-FFmpeg pipe also cannot jump to a new source timestamp after playback starts. Supporting these commands requires an actual PCM gain/Opus re-encode stage and a seekable source restart; neither is wired in today.
- The unchanged sample bot's `/volume` and `/seek` commands therefore cannot be used on Veiled yet. They fail closed instead of confirming an audio change that did not happen.

## Local setup

Use these steps only to run the bot against a local copy of the Veiled server. Do steps 1 to 5 in the server repository. Voice needs the SFU and TURN settings, and `pnpm dev` does not start the SFU.

1. Put a 64-character hexadecimal value in `SFU_GRPC_TOKEN` in the root `.env`. Create one with `openssl rand -hex 32`.
2. Set `TURN_DEV_LOCAL=true` and `TURN_SECRET=<any value>` in `.env`. No TURN server is needed on localhost.
3. Quote any `.env` value that contains `<` or spaces, for example `RESEND_FROM_EMAIL="Name <address>"`. Otherwise `source .env` stops at that line.
4. Start the SFU:
   ```sh
   cd apps/sfu
   set -a; source ../../.env; set +a
   SFU_ID=local-dev-sfu REGION_ID=local PUBLIC_IP=127.0.0.1 GRPC_PUBLIC_URL=127.0.0.1:50051 cargo run
   ```
5. Restart `pnpm dev`, so the websocket service reads `.env`.
6. In this folder, add `VEILED_API_URL=http://localhost:3000/api/v1` to `.env`.
7. Run `npm start`.

## Troubleshooting

| Message | Cause |
| --- | --- |
| `No healthy SFU with available capacity` | The SFU is not running, or it is not registered in Redis |
| `TURN is not configured for assigned region "local"` | `TURN_DEV_LOCAL=true` or `TURN_SECRET` is missing |
| `Veiled returned no ICE servers` | Check that the API has working STUN configuration and, for production NAT traversal, enabled TURN regions and secrets. The bot intentionally fails the join instead of guessing public ICE servers. |
| `SFU_GRPC_TOKEN is required` | The SFU process did not get the variable. Use `set -a` before `source`, and fix any `.env` parse error |
| `MID is not available for publishing` | The DTLS handshake is not done yet. The bot retries up to 20 times |
| `BOT_ENDPOINT_DENIED` on `/voice/join` | The API is running without the voice routes in `botRoutePolicy.ts`. Restart it |
| `Could not remove a reaction` in the bot terminal | Give the bot role the Manage Messages permission |
| `Could not determine the room.` | The bot read `roomId` from the wrong field. `GET /lanes/:laneId` returns `{ success, lane }` |
| `Unknown argument timestamp` when the bot sends an embed | The Prisma client is older than the schema. Run `pnpm db:generate` in the repository root, then restart the API |
