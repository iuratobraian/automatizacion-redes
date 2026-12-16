import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractUsernameFromHref,
  extractAuthorsFromJson,
  extractAuthorFromMeta
} from '../agency-prospect-hunter.mjs';

test('extractUsernameFromHref extrae usuarios de posts, reels y perfiles, y rechaza rutas reservadas', () => {
  assert.equal(extractUsernameFromHref('/tienda_deco/p/ABC123/'), 'tienda_deco');
  assert.equal(extractUsernameFromHref('/ceramica.rosario/reel/XYZ/'), 'ceramica.rosario');
  assert.equal(extractUsernameFromHref('/velas_bh/'), 'velas_bh');
  assert.equal(extractUsernameFromHref('https://www.instagram.com/Deco.Rosario/p/ABC123/?igsh=1'), 'deco.rosario');

  assert.equal(extractUsernameFromHref('/p/ABC123/'), '');
  assert.equal(extractUsernameFromHref('/reel/XYZ/'), '');
  assert.equal(extractUsernameFromHref('/explore/tags/deco/'), '');
  assert.equal(extractUsernameFromHref('/accounts/login/'), '');
  assert.equal(extractUsernameFromHref('/direct/inbox/'), '');
});

test('extractAuthorsFromJson extrae autores de payloads /api/v1/ y GraphQL ignorando rutas reservadas', () => {
  const out = new Set();
  const payload = {
    items: [
      { code: 'AAA111', user: { username: 'Velas.Rosario' } },
      { pk: '123', user: { username: 'explore' } }
    ],
    sections: [
      {
        layout_content: {
          medias: [
            { media: { media_type: 2, user: { username: 'Deco_BH' } } }
          ]
        }
      }
    ],
    data: {
      xdt_api__v1__media__shortcode__web_info: {
        edges: [
          { node: { owner: { username: 'Artesanato.MG' } } }
        ]
      },
      shortcode_media: {
        shortcode: 'BBB222',
        owner: { username: 'ceramica_ar' }
      }
    }
  };

  extractAuthorsFromJson(payload, out);
  assert.deepEqual([...out].sort(), ['artesanato.mg', 'ceramica_ar', 'deco_bh', 'velas.rosario']);
});

test('extractAuthorFromMeta extrae autor desde canonical, ogTitle o hrefs de fallback', () => {
  assert.equal(
    extractAuthorFromMeta({ canonical: 'https://www.instagram.com/deco.rosario/p/ABC/' }),
    'deco.rosario'
  );
  assert.equal(
    extractAuthorFromMeta({ ogTitle: 'Velas de Soja (@velas_rosario) • Fotos y videos de Instagram' }),
    'velas_rosario'
  );
  assert.equal(
    extractAuthorFromMeta({ ogTitle: 'artesanato.bh no Instagram: "Peças feitas à mão"' }),
    'artesanato.bh'
  );
  assert.equal(
    extractAuthorFromMeta({
      ogTitle: 'Instagram',
      hrefs: ['/explore/tags/deco/', '/p/ABC123/', '/tienda.local/']
    }),
    'tienda.local'
  );
});
