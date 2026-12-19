// Preloaded with `node --import` in voice-script tests: replaces fetch with a fake TTS service
// that records each request to $MOCK_FETCH_LOG and returns fake MP3 bytes.
import { appendFileSync } from 'node:fs';
globalThis.fetch = async (url, init = {}) => {
  appendFileSync(process.env.MOCK_FETCH_LOG, JSON.stringify({ url: String(url), headers: init.headers, body: init.body }) + '\n');
  if (String(url).includes('googleapis')) {
    return new Response(JSON.stringify({ audioContent: Buffer.from('ID3fake').toString('base64') }), { status: 200 });
  }
  return new Response(new Uint8Array([0x49, 0x44, 0x33, 1, 2, 3]), { status: 200 });
};
