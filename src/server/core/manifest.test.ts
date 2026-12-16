import { pwaManifest } from './manifest';

describe('pwaManifest', () => {
  it('builds the manifest the apps used to write by hand', () => {
    expect(
      pwaManifest({
        name: 'Example Monitor',
        shortName: 'Example',
        description: 'Example app description',
        backgroundColor: '#eaf4fd',
        themeColor: '#0070cc',
      }),
    ).toEqual({
      name: 'Example Monitor',
      short_name: 'Example',
      description: 'Example app description',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      background_color: '#eaf4fd',
      theme_color: '#0070cc',
      orientation: 'any',
      icons: [
        { src: '/public/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/public/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      ],
    });
  });

  it('defaults the short name and theme colour and adds the maskable icon on request', () => {
    const manifest = pwaManifest({ name: 'Kurs AI', description: 'x', backgroundColor: '#F2F5F9', maskable: true });
    expect(manifest).toMatchObject({ short_name: 'Kurs AI', theme_color: '#F2F5F9' });
    expect(manifest.icons).toContainEqual({
      src: '/public/icons/icon-512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    });
  });
});
