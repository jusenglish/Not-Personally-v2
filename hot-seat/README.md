# Hot Seat companion

A TV hosts the room and phones handle private answers and voting. Bring the physical Hot Seat deck. Supports 3–32 active players per room.

## Host a party

1. Open the service on a TV browser or a laptop connected to the TV. Select **Host a game**, then **Full screen**.
2. Scan the QR code with each phone or open the site, enter the room code and choose a name. The host can play by joining from a phone.
3. New rooms start in **Classic** with a target of 25 points. The host can change the target or switch to **Closest Answer** before starting. Rooms saved before this update keep Closest Answer.
4. In Classic, use a previously passed card or draw three physical cards, choose one and optionally pass a card for another player's next turn. Read the question aloud or also type it. Everyone secretly answers from the Hot Seat player's perspective.
5. The Hot Seat player privately checks the shuffled answers for equivalent wording. Identical text is grouped automatically. A match with the Hot Seat answer gives each matching writer 4 points and ends the round. Duplicate decoys are excluded from voting.
6. Otherwise the Hot Seat reads the anonymous TV board. Everyone else votes on their phone and cannot pick their own answer. A correct guess earns 2 points. Each vote earns the selected answer's author 1 point, including the Hot Seat player.
7. The TV reveals the real answer, every author's name and the points earned. Select **Next round** to rotate the Hot Seat.
8. In **Closest Answer**, only the other players write. The Hot Seat chooses the closest anonymous guess or **All wrong**. Matching winning guesses earn 1 point each.

[Hot Seat scoring and matching rules](https://ultraboardgames.com/hot-seat/game-rules.php)

In **Host controls**, choose a player and a positive whole number under **Adjust score**, then select **Add points** or **Remove points**. Totals cannot go below zero. During an active round, the target is checked at the reveal. Corrections on the results screen immediately update the winner or reopen the next round if everyone is below the target.

## Practice and device screens

**Add practice bots** adds up to three simulated players. When a bot judges, the host can open answers, and the bot handles its review or judging step. Classic bots also write answers and vote. The host and player pages request a screen wake lock while visible on supported HTTPS browsers. Device power settings can override this request.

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

