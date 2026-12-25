const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

// Test MP4 moov parser & recommendTrack in offscreen.js
const src = fs.readFileSync(__dirname + '/../offscreen.js', 'utf8');
const ctx = {
  chrome: { runtime: { onMessage: { addListener() {} }, sendMessage: async () => ({ ok: true }) } },
  URL,
  URLSearchParams,
  DataView,
  Uint8Array,
  DOMException,
  AbortController,
  AbortSignal,
  Blob,
  setInterval,
  clearInterval,
  setTimeout,
  performance: { now: () => Date.now() },
};
vm.runInNewContext(src, ctx, { timeout: 1000 });

// Build minimal synthetic MP4 buffer with moov -> trak -> tkhd (1080x1920), mdhd (scale=1000, dur=15000), stsd (hvc1)
function box(type, body) {
  const out = Buffer.alloc(8 + body.length);
  out.writeUInt32BE(out.length, 0);
  out.write(type, 4, 4, 'ascii');
  body.copy(out, 8);
  return out;
}

const tkhdBody = Buffer.alloc(84);
tkhdBody.writeUInt32BE(1080 << 16, 76);
tkhdBody.writeUInt32BE(1920 << 16, 80);

const mdhdBody = Buffer.alloc(24);
mdhdBody[0] = 0; // version 0
mdhdBody.writeUInt32BE(1000, 12); // timescale
mdhdBody.writeUInt32BE(15000, 16); // duration = 15s

const stsdBody = Buffer.alloc(20);
stsdBody.write('hvc1', 12, 4, 'ascii');

const stbl = box('stbl', box('stsd', stsdBody));
const minf = box('minf', stbl);
const mdia = box('mdia', Buffer.concat([box('mdhd', mdhdBody), minf]));
const trak = box('trak', Buffer.concat([box('tkhd', tkhdBody), mdia]));
const moov = box('moov', trak);
const fakeMp4 = new Uint8Array(Buffer.concat([Buffer.alloc(16), moov]));

const meta = ctx.parseMp4Bytes(fakeMp4);
assert.equal(meta.width, 1080);
assert.equal(meta.height, 1920);
assert.equal(meta.quality, '1080p');
assert.equal(meta.codec, 'H.265');
assert.equal(meta.duration_seconds, 15);

// Test recommendTrack
assert.equal(
  ctx.recommendTrack(
    { width: 1080, height: 1920, size_bytes: 10_000_000 },
    { available: true, track: { width: 1080, height: 1920, size_bytes: 18_000_000 } }
  ),
  'original'
);
assert.equal(
  ctx.recommendTrack(
    { width: 2160, height: 3840, size_bytes: 30_000_000 },
    { available: true, track: { width: 1080, height: 1920, size_bytes: 18_000_000 } }
  ),
  'highest'
);

console.log('mp4-probe & recommend PASS');
