# Hot Seat companion

A TV hosts the room and phones handle private answers and voting. Bring the physical Hot Seat deck. Supports 3–32 active players per room.

## Host a party

1. Open the service on a TV browser or a laptop connected to the TV. Select **Host a game**, then **Full screen**.
2. Scan the QR code with each phone or open the site, enter the room code and choose a name. The host can play by joining from a phone.
3. Optionally change the target in the lobby and select **Save target**. The default is 25.
4. Start the game. The named player reads a physical card aloud. Everyone submits one answer as that person.
5. The TV shows the shuffled eligible answers. Everyone except the Hot Seat player votes. The leaderboard appears with the reveal. **Next round** rotates the seat in join order.
6. Host controls let you skip an unscored round, remove a player, or reset the room for another game.

## Practice and screen timeout

In the host lobby, **Add practice bots** adds up to three players at a time. Start with only bots to watch, or join from your phone first to play. Bots pick sample answers and eligible votes after a short pause. The host reads the physical card when a bot is in the Hot Seat.

While a host or player has the room open, the app automatically asks the browser to keep the screen awake and requests it again when the tab becomes visible. The screen status shows whether the browser granted the request. Power-saving settings can override it. Use the public HTTPS address on phones for this feature.

## Rules and digital decisions

The [publisher's guide](https://dycegames.com/products/hot-seat) describes the physical game. The [instruction sheet](https://manuals.plus/m/a891f3336bf9f5b47fb631d2d70730418cea9ce3bb572bb15c57d73d160cb9e0) specifies the scoring and duplicate rules.

Each vote gives its selected answer's author one point. A correct voter also earns two points. If anyone matches the Hot Seat answer, each matching writer earns four points and voting is skipped. Duplicate decoys are ineligible. Their writers still vote. The server rejects self-votes and sends authors to clients only at reveal.

Matching uses normalized Unicode, case and whitespace. Punctuation and paraphrases remain distinct. If multiple people cross the target, the highest total wins, with equal highest scores sharing the win.

## Local and LAN hosting

Install Node 24 LTS. In this directory run `npm start`. There are no npm dependencies for serving the app. Open `http://localhost:3125` on the host. For phones, use the computer's Wi-Fi IPv4 address and port 3125. The host page selects a LAN address for its QR when opened on localhost. On PCs with VPNs or multiple network adapters, open the correct Wi-Fi URL on the host to force that address. All devices need access to that LAN port. Guest Wi-Fi client isolation may prevent local play.

## Deploy on Render

Use **New → Blueprint**, select the GitHub repository and its main branch, and use the included Render blueprint. If prompted for a blueprint path, use `hot-seat/render.yaml`. Review the Free service, deploy, and open its assigned HTTPS address. The QR uses that public origin so devices can join over cellular or other networks. The health endpoint is `/healthz`.

For manual setup choose a Node web service, root directory `hot-seat`, build command `node --version`, start command `npm start`, Node 24.14.1, one instance, and Free plan. Render supplies PORT.

## Maintenance and recovery

- Keep one server instance per SQLite database. Room updates check the revision before committing. The app stores names, credentials, answers, votes and scores server-side. Keep the database private.
- Local rooms survive process restarts in `data/rooms.sqlite`. Override the path with `ROOM_DB`. A free Render service uses ephemeral storage, so a spin-down, restart or deployment can clear games. Open it before guests arrive and deploy between games. For durable self-hosting, mount a persistent directory and set `ROOM_DB` there. See [Render free service limits](https://render.com/docs/free).
- A temporarily disconnected player can reopen the same room in the same browser profile. The game preserves their role and submissions. After about 45 seconds without a heartbeat, the player is marked offline and omitted from newly started rounds. An active round waits for reconnection. The host may skip it. Removing a current participant voids the unfinished round. Mid-round arrivals begin next round.
- For host recovery reopen the same host URL in the original browser profile. Clearing site data loses that device's credential. Room codes alone do not grant host controls.
- Rooms expire after 24 hours without an update. A new room creation cleans expired records. For backups on a persistent host, stop the server before copying its data directory.
- Run `npm test` for rules regression tests. For the browser suite, start the app, install Playwright for testing (`npm install --no-save --package-lock=false playwright@1.56.1`, then `npx playwright install chromium`) and run `node tests/browser.mjs`. Set `TEST_URL` to test another deployment. The suite creates actual rooms and uses 20 isolated Chromium contexts plus two hosts.
- The QR encoder is vendored from qrcode-terminal. See vendor notices and inline headers. No third-party QR service receives join links.

