# Putting Infinite Jeopardy online

You need two accounts: **Cloudflare** (hosting, free plan) and **Anthropic** (the AI, pay as you go).
**Firebase is not needed.** The rooms and buzzers run on Cloudflare Durable Objects instead.
Do the steps in order. Every command runs in PowerShell from the `infinite-jeopardy` repo folder.

## 1. Cloudflare account and first deploy (about 10 minutes)

1. Make a free account at https://dash.cloudflare.com/sign-up.
2. In the repo folder, install and log in. A browser tab opens to approve it:
   ```
   npm install
   npx wrangler login
   ```
3. Deploy:
   ```
   npx wrangler deploy
   ```
   It prints a link like `https://infinite-jeopardy.<your-subdomain>.workers.dev`. Open it: the game already works,
   using the built-in demo boards.

## 2. The AI key (about 5 minutes, about $5)

1. Make an account at https://console.anthropic.com.
2. **Billing:** add a small amount of credit ($5 makes roughly 2,000 boards with Claude Haiku 5.5).
3. **Limits:** set a monthly spend limit (for example $5) so it can never cost more than that.
4. **API Keys:** create a key named `infinite-jeopardy`. Copy it.
5. Give it to Cloudflare as a secret (paste the key when it asks; it is never stored in the code):
   ```
   npx wrangler secret put ANTHROPIC_API_KEY
   ```
6. Reload the site. The "No AI key yet" note on the setup screen disappears and any topic works.

Extra guards are built in and can be changed in `wrangler.jsonc`: `DAILY_BOARD_LIMIT` (100 boards a day for the
whole site) and `HOURLY_BOARDS_PER_IP` (20 an hour per network). Redeploy after changing them.

## 3. Put it on infinite-jeopardy.jakejuip.xyz

Done: the live game is at https://infinite-jeopardy.jakejuip.xyz (Cloudflare DNS, custom domain on the Worker).

Cloudflare can only attach a Worker to a domain whose DNS it manages. Two choices:

**Option A, recommended: let Cloudflare run the DNS for jakejuip.xyz (free).** You keep the domain registered at IONOS.
1. Cloudflare dashboard, **Add a domain**, type `jakejuip.xyz`, pick the Free plan.
2. Cloudflare copies your existing DNS records. Compare them with IONOS (Domains & SSL, jakejuip.xyz, DNS) so the
   portfolio and any email records are all there before you switch.
3. At IONOS, change the domain's **name servers** to the two Cloudflare gives you. It can take a few hours.
4. When Cloudflare says the domain is active: Workers & Pages, `infinite-jeopardy`, Settings, **Domains & Routes**,
   **Add**, Custom domain, `infinite-jeopardy.jakejuip.xyz`. Cloudflare makes the DNS record and the HTTPS certificate.

**Option B: keep DNS at IONOS.** Use the `workers.dev` link as is, and embed it in the portfolio (step 4) or add a
link to it. A redirect from IONOS works too, but players would see the workers.dev address.

## 4. As a widget on the portfolio

Paste this where the game should appear on jakejuip.xyz (swap in the workers.dev link if you chose option B):

```html
<iframe src="https://infinite-jeopardy.jakejuip.xyz/" title="Infinite Jeopardy"
  style="width:100%;aspect-ratio:16/9;border:0;border-radius:16px"
  allow="fullscreen; autoplay"></iframe>
<p><a href="https://infinite-jeopardy.jakejuip.xyz/">Open Infinite Jeopardy full screen</a></p>
```

The game only allows itself to be framed by `jakejuip.xyz` and its subdomains (see `public/_headers`).
Phones should always use the real link (`/play`), not the embed.

## 5. The phone app

Nothing to set up: the site is already an installable app (PWA). On an iPhone, open the `/play` link in Safari, tap
**Share**, then **Add to Home Screen**. Inside the app, use **Scan the TV's QR** to join or to host.

## Feedback to Google Drive

When a match ends, every screen offers an optional 5-star "how well was the difficulty tuned?" with a few follow-ups.
Answers wait safely in Cloudflare until a Google Sheet accepts them, so you can set this up any time.

1. In Google Drive, make a new Sheet (say, "Infinite Jeopardy feedback"). Open **Extensions > Apps Script**.
2. Delete the sample code, paste in everything from `google/feedback-sheet.gs`, and save.
3. Make up a long random password. In Apps Script: **Project Settings** (gear) > **Script Properties** >
   add `FEEDBACK_KEY` with that password as the value.
4. **Deploy > New deployment > Web app**. "Execute as": **Me**. "Who has access": **Anyone** (the password is what
   keeps others out). Approve the permissions, then copy the web app URL (it ends in `/exec`).
5. Give Cloudflare both, then deploy the game:
   ```
   npx wrangler secret put FEEDBACK_URL
   npx wrangler secret put FEEDBACK_KEY
   npx wrangler deploy
   ```

Play a match to the end and rate it. Within about two minutes the Sheet gets two tabs: **Responses** (stars, too
easy or hard, categories, clue problems, comments) and **Clues** (every clue of each rated game and how it played).
If you change the script later, use **Deploy > Manage deployments > Edit > New version** so the URL stays the same.

No names, room codes or IP addresses are sent. Typed comments are only offered on teen and adult boards. If the site
has a privacy policy, mention that match ratings are collected.

## 6. Updating later

After any change: `npm test`, then `npx wrangler deploy`. Rooms in progress survive a deploy.

## Watching the AI

`npx wrangler tail --format pretty` streams live logs. Boards that needed fixing show up as `board call ... needs work`
with the reasons; a board that failed every try is rare and shows the players a "try again" message.

## What it costs

- **AI:** about $0.002 to $0.01 per board (up to three calls, including small clue repairs), capped by your Anthropic spend limit.
- **Cloudflare:** the free Workers plan, including SQLite-backed Durable Objects, should cover family game nights.
  Check Workers & Pages, `infinite-jeopardy`, Metrics if it ever gets busy.

## Ads (Google H5 Games Ads)

Off until you set it up. One full-screen ad can show on the TV and on each player's phone as a board starts being
written; the host phone never gets one, and boards for under 13s never ask for one.

1. Get an approved AdSense account for `jakejuip.xyz`, then apply for H5 Games Ads (beta, approval not guaranteed):
   https://adsense.google.com/start/h5-games-ads/
2. In AdSense: leave **Auto ads off** for this site, and set up a consent message under **Privacy & messaging**.
   The site also needs a privacy policy page.
3. Put your publisher ID in `CLIENT` in `public/js/ads.js`.
4. Add `ads.txt` with the line AdSense gives you (`google.com, pub-..., DIRECT, f08c47fec0942fa0`). It is read
   from the root domain, `jakejuip.xyz/ads.txt`, unless that file names this subdomain.
5. The portfolio embed must keep `allow="fullscreen; autoplay"` on the iframe.
6. Deploy. To try it first, open the site with `?adtest=1` for Google's mock ads. Never click your own real ads.
