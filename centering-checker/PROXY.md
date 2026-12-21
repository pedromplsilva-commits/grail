# Setting up the proxy for card identification (free)

Card identification and the AI border check send the card photo to an AI model. On GitHub Pages, they do that through a small Cloudflare Worker that you own (`worker.js`). The worker keeps your key secret.

Everything below can be done for free: Google's Gemini API free tier, Cloudflare Workers' free plan, and the free Pokémon TCG API.

## 1. Get a free Gemini API key

1. Go to https://aistudio.google.com and sign in with a Google account.
2. Select **Get API key** → **Create API key**, and copy it.
3. Don't add a billing account to the project. Without one, Google can't charge you. Once you use up the free daily limit, requests just fail until the next day.

Note: on the free tier, Google may use what you send to improve its products. Here that means photos of your cards.

## 2. Create the worker

1. Sign up for free at https://dash.cloudflare.com. No card needed.
2. Go to **Compute (Workers)** → **Create** → **Start with Hello World**. Name it something like `card-proxy`, then select **Deploy**.
3. Select **Edit code**, delete everything, paste in the full contents of `worker.js`, and select **Deploy**.
4. Go to the worker's **Settings** → **Variables and Secrets** → **Add**. Choose type **Secret**, name it `GEMINI_API_KEY`, paste your key, and save.
5. Copy the worker's address, for example `https://card-proxy.yourname.workers.dev`.

## 3. Connect the page

The proxy address is fixed in the code: `const PROXY = '...'` near the top of the script in `index.html`. If you ever rename the worker, change that line and push.

## 4. eBay link import (free eBay API keys)

eBay blocks the proxy from opening listing pages, so the proxy uses eBay's official Browse API instead. It's free.

1. Sign up at https://developer.ebay.com with your eBay account. Approval can take up to a day.
2. Go to **Application Keys** and create a **Production** keyset.
3. eBay asks about **Marketplace account deletion notifications**. Choose the exemption: this proxy does not store any eBay data.
4. In the Cloudflare worker, go to **Settings** → **Variables and Secrets**. Add two **Secrets**:
   - `EBAY_CLIENT_ID`: the **App ID (Client ID)**
   - `EBAY_CLIENT_SECRET`: the **Cert ID (Client Secret)**

Item links (`ebay.com/itm/...`, any eBay country) and share links (`ebay.io/m/...`) both work.

## Optional settings

- `MODEL`: the default is `gemini-3.8-flash`. If Google renames or retires it, copy a current free Flash model ID from AI Studio and set it here.
- `ANTHROPIC_API_KEY` (secret): use Claude instead (paid). This is only used when `GEMINI_API_KEY` is not set.
- `POKEMONTCG_KEY` (secret): a free key from https://dev.pokemontcg.io, which raises the daily limit for card lookups and prices.
- `ALLOWED_ORIGIN`: set this only if you move the page to another domain.

## Troubleshooting

- **"Couldn't read the card"**: open `https://<your-worker>/lookup?name=Pikachu` in a browser. If it says `origin not allowed`, the worker is running. Then check that `GEMINI_API_KEY` is set. If you just did several cards in a row, wait a minute; the free tier allows only a few requests per minute.
- **Nothing happens**: check the `PROXY` line in `index.html` matches the worker's address.
