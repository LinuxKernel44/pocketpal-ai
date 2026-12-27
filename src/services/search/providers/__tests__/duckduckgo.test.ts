import {
  DDG_BLOCKED_MESSAGE,
  DuckDuckGoProvider,
  parseDuckDuckGoHtml,
} from '../duckduckgo';

/** One result as the live page lays it out, trimmed to what is read. */
const result = (href: string, title: string, snippet?: string) => `
  <div class="links_main links_deep result__body">
    <h2 class="result__title">
      <a rel="nofollow" class="result__a" href="${href}">${title}</a>
    </h2>
    <a class="result__url" href="${href}">example.org</a>
    ${snippet ? `<a class="result__snippet" href="${href}">${snippet}</a>` : ''}
  </div>`;

const redirect = (url: string) =>
  `//duckduckgo.com/l/?uddg=${encodeURIComponent(url)}&amp;rut=abc`;

const respond = (body: string) => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    headers: {get: () => null},
    text: () => Promise.resolve(body),
  } as unknown as Response);
};

describe('parseDuckDuckGoHtml', () => {
  it('reads the target URL, title and snippet of each result', () => {
    const html =
      result(
        redirect('https://github.com/ggml-org/llama.cpp?a=1&b=2'),
        'llama.cpp &amp; <b>Android</b>',
        'Run <b>LLMs</b> on a phone&#x27;s CPU &lt;fast&gt;.',
      ) + result(redirect('https://example.org/b'), 'Second');

    expect(parseDuckDuckGoHtml(html)).toEqual([
      {
        title: 'llama.cpp & Android',
        url: 'https://github.com/ggml-org/llama.cpp?a=1&b=2',
        snippet: "Run LLMs on a phone's CPU <fast>.",
      },
      {title: 'Second', url: 'https://example.org/b', snippet: ''},
    ]);
  });

  it('never gives a result the next one’s snippet', () => {
    const html =
      result(redirect('https://a.example'), 'A') +
      result(redirect('https://b.example'), 'B', 'about B');

    expect(parseDuckDuckGoHtml(html).map(h => h.snippet)).toEqual([
      '',
      'about B',
    ]);
  });

  it('drops ads and links that are not web pages', () => {
    const html =
      result('https://duckduckgo.com/y.js?ad_domain=shop', 'Ad', 'buy') +
      result(redirect('javascript:alert(1)'), 'Script') +
      result(redirect('https://ok.example'), 'Kept');

    expect(parseDuckDuckGoHtml(html).map(h => h.title)).toEqual(['Kept']);
  });
});

describe('DuckDuckGoProvider', () => {
  const provider = new DuckDuckGoProvider();

  it('encodes the query and keeps the asked number of results', async () => {
    respond(
      ['a', 'b', 'c']
        .map(n => result(redirect(`https://${n}.example`), n))
        .join(''),
    );

    const hits = await provider.search('météo à Paris', {maxResults: 2});

    expect(hits).toHaveLength(2);
    expect((global.fetch as jest.Mock).mock.calls[0][0]).toBe(
      'https://html.duckduckgo.com/html/?q=m%C3%A9t%C3%A9o%20%C3%A0%20Paris',
    );
  });

  it('says so when the page is a human check', async () => {
    respond('<div class="anomaly-modal__box">Select all ducks</div>');

    await expect(provider.search('q', {maxResults: 3})).rejects.toThrow(
      DDG_BLOCKED_MESSAGE,
    );
  });

  it('returns nothing for a page with no results', async () => {
    respond('<div class="no-results">No results.</div>');

    await expect(provider.search('q', {maxResults: 3})).resolves.toEqual([]);
  });

  it('rejects a page it cannot read instead of calling it empty', async () => {
    respond('<html>redesigned</html>');

    await expect(provider.search('q', {maxResults: 3})).rejects.toThrow(
      'unexpected response',
    );
  });
});
