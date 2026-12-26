import { createCoverLookup } from './cover';

describe('cover lookup (Spotify oEmbed)', () => {
  let asked: string[];
  let answer: () => Response;

  const fakeFetch: typeof fetch = async (input) => {
    asked.push(String(input));

    return answer();
  };

  beforeEach(() => {
    asked = [];
    answer = () => Response.json({ thumbnail_url: 'https://i.scdn.co/image/abc' });
  });

  it('takes the cover hosts oEmbed uses today', async () => {
    answer = () => Response.json({ thumbnail_url: 'https://image-cdn-ak.spotifycdn.com/image/ab67' });
    expect(await createCoverLookup(fakeFetch)('a')).toBe('https://image-cdn-ak.spotifycdn.com/image/ab67');
  });

  it('takes the 640 px version of a 300 px album cover', async () => {
    answer = () =>
      Response.json({
        thumbnail_url: 'https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e02124a8161fdeb39f3cd50c2f2',
      });
    expect(await createCoverLookup(fakeFetch)('a')).toBe(
      'https://image-cdn-ak.spotifycdn.com/image/ab67616d0000b273124a8161fdeb39f3cd50c2f2',
    );
  });

  it('asks oEmbed for the song page and caches the cover', async () => {
    const cover = createCoverLookup(fakeFetch);

    expect(await cover('Track1')).toBe('https://i.scdn.co/image/abc');
    expect(await cover('Track1')).toBe('https://i.scdn.co/image/abc');

    expect(asked).toEqual(['https://open.spotify.com/oembed?url=https%3A%2F%2Fopen.spotify.com%2Ftrack%2FTrack1']);
  });

  it('forgets the covers on clear, so the next game asks again', async () => {
    const cover = createCoverLookup(fakeFetch);
    await cover('Track1');
    cover.clear();
    await cover('Track1');
    expect(asked).toHaveLength(2);
  });

  it('does not keep a cover whose search ended after clear', async () => {
    const cover = createCoverLookup(fakeFetch);
    const search = cover('Track1');
    cover.clear();
    await search;
    await cover('Track1');
    expect(asked).toHaveLength(2);
  });

  it('gives null (the placeholder) for an error, a wrong shape, another image host or no network', async () => {
    answer = () => new Response('nope', { status: 404 });
    expect(await createCoverLookup(fakeFetch)('a')).toBeNull();
    answer = () => Response.json({ title: 'x' });
    expect(await createCoverLookup(fakeFetch)('a')).toBeNull();
    answer = () => Response.json({ thumbnail_url: 'https://evil.test/x.png' });
    expect(await createCoverLookup(fakeFetch)('a')).toBeNull();
    answer = () => Response.json({ thumbnail_url: 'http://image-cdn-ak.spotifycdn.com/x' });
    expect(await createCoverLookup(fakeFetch)('a')).toBeNull();

    answer = () => {
      throw new TypeError('fetch failed');
    };

    expect(await createCoverLookup(fakeFetch)('a')).toBeNull();
  });
});
