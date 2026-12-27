import type {SearchProvider, SearchHit, SearchOptions} from '../types';
import {fetchJson} from './http';

export const SEARXNG_URL_MISSING_MESSAGE =
  'SearXNG address not set. Add it in Settings → Internet Search.';

interface SearxngResult {
  title?: string;
  url?: string;
  content?: string;
  publishedDate?: string | null;
}

interface SearxngResponse {
  results?: SearxngResult[];
}

/** Accepts the address as people paste it: with a trailing slash or `/search`. */
export const searxngBaseUrl = (raw: string): string | null => {
  const trimmed = raw.trim();
  if (!/^https?:\/\/[^\s/]+/i.test(trimmed)) {
    return null;
  }
  return trimmed
    .split(/[?#]/)[0]
    .replace(/\/+$/, '')
    .replace(/\/search$/i, '');
};

/** "user:password" is sent as Basic credentials, anything else as a token. */
const authorization = (secret: string): string =>
  secret.includes(':')
    ? `Basic ${btoa(unescape(encodeURIComponent(secret)))}`
    : `Bearer ${secret}`;

export class SearxngProvider implements SearchProvider {
  readonly id = 'searxng' as const;

  constructor(
    private getKey: () => string,
    private getUrl: () => string,
  ) {}

  async search(
    query: string,
    opts: SearchOptions,
    signal?: AbortSignal,
  ): Promise<SearchHit[]> {
    const base = searxngBaseUrl(this.getUrl());
    if (!base) {
      throw new Error(SEARXNG_URL_MISSING_MESSAGE);
    }
    const secret = (this.getKey() ?? '').trim();
    const data = await fetchJson<SearxngResponse | null>(
      `${base}/search?q=${encodeURIComponent(query)}&format=json`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...(secret ? {Authorization: authorization(secret)} : {}),
        },
        signal,
      },
      {retryOn429: true},
    );
    if (!Array.isArray(data?.results)) {
      throw new Error('unexpected response');
    }
    return data.results.slice(0, opts.maxResults).map(r => ({
      title: r.title ?? '',
      url: r.url ?? '',
      snippet: r.content ?? '',
      ...(r.publishedDate ? {publishedAt: r.publishedDate} : {}),
    }));
  }
}
