import type {SearchProvider, SearchHit, SearchOptions} from '../types';
import {fetchText} from './http';

/** The script-free results page. No key, no account. */
const DDG_HTML_URL = 'https://html.duckduckgo.com/html/';

/** That page is meant for browsers; an HTTP-library agent is challenged more. */
const BROWSER_UA =
  'Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';

export const DDG_BLOCKED_MESSAGE =
  'DuckDuckGo asked for a human check. Try again later, or choose another provider in Settings → Internet Search.';

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

const decodeEntities = (text: string): string =>
  text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] !== '#') {
      return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
    }
    const hex = entity[1] === 'x' || entity[1] === 'X';
    const code = parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
    return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });

/** Tags go first, so an encoded "&lt;tag&gt;" survives as the text it is. */
const plainText = (html: string): string =>
  decodeEntities(html.replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();

/** Result links are redirects carrying the target in `uddg`; ads are not. */
const targetUrl = (href: string): string | null => {
  const decoded = decodeEntities(href);
  const uddg = /[?&]uddg=([^&]+)/.exec(decoded)?.[1];
  let url: string;
  try {
    url = uddg ? decodeURIComponent(uddg) : decoded;
  } catch {
    return null;
  }
  if (!/^https?:\/\//i.test(url)) {
    return null;
  }
  return /^https?:\/\/([a-z]+\.)?duckduckgo\.com\//i.test(url) ? null : url;
};

const TITLE_LINK =
  /<a\b[^>]*class="result__a"[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g;
const SNIPPET = /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/;

export const parseDuckDuckGoHtml = (html: string): SearchHit[] => {
  const links = [...html.matchAll(TITLE_LINK)];
  const hits: SearchHit[] = [];
  links.forEach((link, i) => {
    const url = targetUrl(link[1]);
    if (!url) {
      return;
    }
    // A result's snippet sits between its title link and the next one.
    const block = html.slice(link.index, links[i + 1]?.index);
    hits.push({
      title: plainText(link[2]),
      url,
      snippet: plainText(SNIPPET.exec(block)?.[1] ?? ''),
    });
  });
  return hits;
};

export class DuckDuckGoProvider implements SearchProvider {
  readonly id = 'duckduckgo' as const;

  async search(
    query: string,
    opts: SearchOptions,
    signal?: AbortSignal,
  ): Promise<SearchHit[]> {
    const html = await fetchText(
      `${DDG_HTML_URL}?q=${encodeURIComponent(query)}`,
      {
        method: 'GET',
        headers: {Accept: 'text/html', 'User-Agent': BROWSER_UA},
        signal,
      },
    );
    const hits = parseDuckDuckGoHtml(html);
    if (hits.length > 0) {
      return hits.slice(0, opts.maxResults);
    }
    if (html.includes('anomaly-modal')) {
      throw new Error(DDG_BLOCKED_MESSAGE);
    }
    // An empty answer and a page we can no longer read must not look alike.
    if (!html.includes('no-results')) {
      throw new Error('unexpected response');
    }
    return [];
  }
}
