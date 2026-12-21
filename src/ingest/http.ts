/**
 * Rate-limited HTTP.
 *
 * The 2026-09-29 spike used 1.5s between requests against continente.pt and was never throttled or
 * challenged. That interval is the contract: continente's robots.txt disallows the faceted search
 * parameters but not product detail pages, so the sitemap path is sanctioned — and the way to keep
 * it sanctioned is to stay slow. Every request in this app goes through one of these.
 */

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export type HttpResponse = {
  status: number;
  /** `Location` header, present on a redirect. Empty string when absent. */
  location: string;
  body: string;
};

export type Http = {
  /** Follows redirects. Use for sitemaps. */
  get(url: string): Promise<HttpResponse>;
  /**
   * Does not follow redirects. Use for product pages.
   *
   * Continente answers a live product with `200` and the full page, and a delisted one with `302`
   * to the homepage and an empty body — measured on both cases. So one request settles liveness
   * *and* returns the content, where a HEAD-then-GET pair would cost two. At 1.5s apart across ~52
   * products that is the difference between a 2.6-minute and a 1.3-minute pass, which is what
   * makes a ten-minute refresh cadence affordable.
   */
  getManual(url: string): Promise<HttpResponse>;
};

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * How many times a request that never got an answer is tried again.
 *
 * Not for HTTP errors — a 404 or a 503 is an answer and the caller decides what it means. This is
 * for the transport failing outright, which is common enough to have already cost us data: a crawl
 * lost 51 already-fetched products to one `fetch failed`, and reading centroxogo.pt on 2026-09-30
 * hit `SocketError: other side closed` ten requests in, from a server that had been answering
 * normally. One retry covers a dropped keep-alive; three would just be leaning on a host that has
 * stopped wanting to talk to us.
 */
const MAX_ATTEMPTS = 2;

/**
 * Serialises every request through one queue with a minimum gap, so concurrency at the call site
 * cannot turn into concurrency at the retailer.
 */
export function politeHttp(minIntervalMs = 1500): Http {
  let chain: Promise<unknown> = Promise.resolve();

  const enqueue = async <T>(work: () => Promise<T>): Promise<T> => {
    const run = chain.then(async () => {
      const result = await work();
      await sleep(minIntervalMs);
      return result;
    });
    chain = run.catch(() => undefined);
    return run;
  };

  const request = async (url: string, redirect: 'follow' | 'manual'): Promise<HttpResponse> => {
    let last: unknown;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const res = await fetch(url, { redirect, headers: { 'user-agent': USER_AGENT } });
        return {
          status: res.status,
          location: res.headers.get('location') ?? '',
          body: await res.text(),
        };
      } catch (error) {
        last = error;
        // The retry waits longer than the ordinary interval, and the queue's own gap still follows
        // it. Backing off is the only polite reading of a connection we did not get.
        if (attempt < MAX_ATTEMPTS) await sleep(minIntervalMs * 2 * attempt);
      }
    }
    throw last;
  };

  return {
    get: (url) => enqueue(() => request(url, 'follow')),
    getManual: (url) => enqueue(() => request(url, 'manual')),
  };
}
