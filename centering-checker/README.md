# Card centering checker

Measure a trading card's centering from a photo of its front and back. The page straightens the card and marks each cut edge and each printed border. It shows every border in millimetres, the left/right and top/bottom ratios, and the centering grade for PSA, BGS, SGC, CGC, TAG, ACE and Edge.

**Live:** https://pedromplsilva-commits.github.io/card-centering/

Centering runs entirely in your browser, and no photos are uploaded. Pokémon card identification sends the front photo to an AI model (free with Gemini) through your own proxy. See [PROXY.md](PROXY.md) to set it up.

## Files

- `index.html`: the page
- `centering-core.js`: the edge detection and measuring code
- `worker.js`: the Cloudflare Worker proxy for card identification
