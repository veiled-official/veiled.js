# Dual-platform bot

One bot that runs the same handlers on Discord and Veiled. `platforms.js` creates one client for each platform. `handlers.js` holds the shared code.

## Run it

1. Run `npm ci` in this folder.
2. Copy `.env.example` to `.env`.
3. Set `DISCORD_TOKEN` and `VEILED_BOT_TOKEN`. To run one platform only, set `ONLY_PLATFORM` to `discord` or `veiled`.
4. Turn on the message content intent for the bot on each platform.
5. Run `npm start`.

`VEILED_API_URL` and `VEILED_GATEWAY_URL` are optional. Use the origin only, for example `http://localhost:3000`.

## Commands

| Command | Action |
| --- | --- |
| `.ping` | Replies with Pong and the platform name |
| `.button` | Sends a button. A click gets a private reply |
| `.react` | Adds a reaction and asks for a ✅ reaction |
| `/whisper` | Replies with a private message |

On Discord, the bot registers `/whisper` in the server `DISCORD_GUILD_ID` only. On Veiled, it registers `/whisper` in each room that has the bot. Both replace the commands that the bot has there, so use a test bot.
