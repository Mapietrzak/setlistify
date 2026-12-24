# Setlistify

Learn the set before the show, and keep every one you've been to. Setlistify is a web app that turns setlists from [setlist.fm](https://www.setlist.fm) into Spotify playlists, including a forecast of what an artist will probably play next.

**Status:** early development. You can connect your accounts, browse real setlists, save them as Spotify playlists, and log the shows you go to in a playlist that grows all year. If a show has no setlist, the app can estimate one from nearby shows. The original command-line version is archived at [setlistify-cli](https://github.com/Mapietrzak/setlistify-cli).

## How it works

- The app runs in the browser. You bring your own Spotify client ID and setlist.fm API key.
- Your keys and show log are saved only in your browser. The log can be downloaded as a backup.
- setlist.fm doesn't accept calls from browsers, so a small Cloudflare Worker passes those requests along with your key. It doesn't store or log the key.

## Development

Requires Node.js 22.12 or newer.

```bash
npm install
npm run dev
```

Open <http://127.0.0.1:8888>. Use `127.0.0.1` rather than `localhost`, because Spotify doesn't accept `localhost` for logins.

| Command | What it does |
|---|---|
| `npm run dev` | Runs the app and the relay together |
| `npm test` | Runs the tests |
| `npm run typecheck` | Checks types. Run `npm run build` or `npm run dev` once first, which generates some of them |
| `npm run build` | Builds for production, then checks types |

## Attribution

Setlist data comes from [setlist.fm](https://www.setlist.fm). Setlistify isn't affiliated with setlist.fm or Spotify.
