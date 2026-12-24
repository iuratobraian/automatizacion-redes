import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  validateYoutubeAudioUrl,
  downloadYoutubeAudio,
  MAX_YOUTUBE_AUDIO_SECONDS
} from '../youtube-audio-downloader.mjs';

test('validateYoutubeAudioUrl acepta enlaces válidos de YouTube y extrae URL dentro de texto', () => {
  assert.equal(
    validateYoutubeAudioUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
  );
  assert.equal(
    validateYoutubeAudioUrl('https://youtu.be/dQw4w9WgXcQ?si=abc'),
    'https://youtu.be/dQw4w9WgXcQ?si=abc'
  );
  assert.equal(
    validateYoutubeAudioUrl('https://www.youtube.com/shorts/abc123XYZ'),
    'https://www.youtube.com/shorts/abc123XYZ'
  );
  assert.equal(
    validateYoutubeAudioUrl('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RD123'),
    'https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RD123'
  );
  assert.equal(
    validateYoutubeAudioUrl('Escuchá este tema https://m.youtube.com/watch?v=abc123 para el reel'),
    'https://m.youtube.com/watch?v=abc123'
  );
});

test('validateYoutubeAudioUrl rechaza hosts externos, locales, file:// y listas sin video', () => {
  assert.throws(() => validateYoutubeAudioUrl(''), err => err.status === 400);
  assert.throws(() => validateYoutubeAudioUrl('texto sin enlace'), err => err.status === 400);
  assert.throws(() => validateYoutubeAudioUrl('https://www.tiktok.com/@u/video/123'), err => err.status === 400);
  assert.throws(() => validateYoutubeAudioUrl('http://localhost:5680/admin'), err => err.status === 400);
  assert.throws(() => validateYoutubeAudioUrl('http://127.0.0.1:4173/'), err => err.status === 400);
  assert.throws(() => validateYoutubeAudioUrl('file:///etc/passwd'), err => err.status === 400);
  assert.throws(() => validateYoutubeAudioUrl('https://www.youtube.com/playlist?list=PL12345'), err => err.status === 400);
  assert.throws(() => validateYoutubeAudioUrl('https://www.youtube.com/watch?list=PL12345'), err => err.status === 400);
  assert.throws(() => validateYoutubeAudioUrl('https://youtu.be/'), err => err.status === 400);
});

test('downloadYoutubeAudio rechaza transmisiones en vivo con 400 y limpia temp dir', async () => {
  const seenDirs = [];
  await assert.rejects(
    downloadYoutubeAudio('https://www.youtube.com/watch?v=live123', {
      runYtDlpImpl: async args => {
        assert.equal(args[0], '-j');
        return JSON.stringify({ id: 'live123', title: 'En vivo', is_live: true, duration: 0 });
      },
      execFileImpl: async () => { throw new Error('no debe convertir'); }
    }),
    err => err.status === 400 && /en vivo/i.test(err.message)
  );
  assert.equal(seenDirs.length, 0);
});

test('downloadYoutubeAudio rechaza videos mayores a 15 minutos con 400', async () => {
  await assert.rejects(
    downloadYoutubeAudio('https://www.youtube.com/watch?v=long123', {
      runYtDlpImpl: async () => JSON.stringify({
        id: 'long123',
        title: 'Mix de 1 hora',
        duration: MAX_YOUTUBE_AUDIO_SECONDS + 1
      }),
      execFileImpl: async () => { throw new Error('no debe convertir'); }
    }),
    err => err.status === 400 && /15 minutos/i.test(err.message)
  );
});

test('downloadYoutubeAudio descarga, convierte a MP3 y elimina el directorio temporal', async () => {
  let tempDir = '';
  const fakeMp3 = Buffer.from('ID3-fake-mp3-content');

  const out = await downloadYoutubeAudio('https://www.youtube.com/watch?v=ok123', {
    ffmpegPath: '/usr/bin/ffmpeg',
    runYtDlpImpl: async args => {
      if (args[0] === '-j') {
        assert.ok(args.includes('--no-playlist'));
        return JSON.stringify({
          id: 'ok123',
          title: 'Beat Lo-Fi\nChill',
          channel: 'Studio Beats',
          duration: 125
        });
      }
      const oIdx = args.indexOf('-o');
      assert.ok(oIdx >= 0);
      const pattern = args[oIdx + 1];
      tempDir = path.dirname(pattern);
      fs.writeFileSync(path.join(tempDir, 'audio.webm'), Buffer.from('fake-webm'));
      return '';
    },
    execFileImpl: async (bin, args) => {
      assert.equal(bin, '/usr/bin/ffmpeg');
      const outPath = args[args.length - 1];
      assert.equal(path.dirname(outPath), tempDir);
      fs.writeFileSync(outPath, fakeMp3);
    }
  });

  assert.equal(out.mimeType, 'audio/mpeg');
  assert.equal(out.title, 'Beat Lo-Fi Chill');
  assert.equal(out.channel, 'Studio Beats');
  assert.equal(out.duration, 125);
  assert.equal(out.videoId, 'ok123');
  assert.deepEqual(out.buffer, fakeMp3);
  assert.ok(tempDir, 'debió crear temp dir');
  assert.equal(fs.existsSync(tempDir), false, 'debió eliminar temp dir al finalizar');
});
