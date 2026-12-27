import {
  SEARXNG_URL_MISSING_MESSAGE,
  SearxngProvider,
  searxngBaseUrl,
} from '../searxng';

const respond = (body: unknown) => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    headers: {get: () => null},
    text: () => Promise.resolve(JSON.stringify(body)),
  } as unknown as Response);
};

const request = () => {
  const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
  return {url: url as string, headers: init.headers as Record<string, string>};
};

const provider = (secret = '', url = 'https://searx.example.org') =>
  new SearxngProvider(
    () => secret,
    () => url,
  );

describe('searxngBaseUrl', () => {
  it.each([
    ['https://s.example.org', 'https://s.example.org'],
    [' https://s.example.org/ ', 'https://s.example.org'],
    ['https://s.example.org/search?q=1', 'https://s.example.org'],
    ['http://10.0.0.1:8890/searxng/', 'http://10.0.0.1:8890/searxng'],
  ])('reads %s', (raw, base) => {
    expect(searxngBaseUrl(raw)).toBe(base);
  });

  it.each(['', 's.example.org', 'file:///etc/passwd', 'https://'])(
    'rejects %p',
    raw => {
      expect(searxngBaseUrl(raw)).toBeNull();
    },
  );
});

describe('SearxngProvider', () => {
  it('asks for JSON and maps the results', async () => {
    respond({
      results: [
        {
          title: 'A',
          url: 'https://a.example',
          content: 'about',
          publishedDate: '2026-12-01',
        },
        {title: 'B', url: 'https://b.example', publishedDate: null},
      ],
    });

    await expect(
      provider().search('a b', {maxResults: 5}),
    ).resolves.toStrictEqual([
      {
        title: 'A',
        url: 'https://a.example',
        snippet: 'about',
        publishedAt: '2026-12-01',
      },
      {title: 'B', url: 'https://b.example', snippet: ''},
    ]);
    expect(request().url).toBe(
      'https://searx.example.org/search?q=a%20b&format=json',
    );
    expect(request().headers.Authorization).toBeUndefined();
  });

  it('sends a token as Bearer and user:password as Basic', async () => {
    respond({results: []});
    await provider('t0ken').search('q', {maxResults: 1});
    expect(request().headers.Authorization).toBe('Bearer t0ken');

    respond({results: []});
    await provider('me:secret').search('q', {maxResults: 1});
    expect(request().headers.Authorization).toBe('Basic bWU6c2VjcmV0');
  });

  it('sends nothing without an address', async () => {
    respond({results: []});

    await expect(
      provider('t', '').search('q', {maxResults: 1}),
    ).rejects.toThrow(SEARXNG_URL_MISSING_MESSAGE);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
