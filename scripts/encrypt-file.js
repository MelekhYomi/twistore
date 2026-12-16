/* Encrypt a download file with AES-256-GCM for private storage.
   Usage: node scripts/encrypt-file.js input.apk output.apk.bin KEY_BASE64
   Generate a key: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))" */
const fs = require('fs');
const crypto = require('crypto');

const [input, output, keyB64] = process.argv.slice(2);
if (!input || !output || !keyB64) {
  console.error('Usage: node scripts/encrypt-file.js input output KEY_BASE64');
  process.exit(1);
}

const key = Buffer.from(keyB64, 'base64');
if (key.length !== 32) {
  console.error('The key must be 32 bytes, base64 encoded.');
  process.exit(1);
}

const iv = crypto.randomBytes(12);
const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
const body = Buffer.concat([cipher.update(fs.readFileSync(input)), cipher.final()]);
fs.writeFileSync(output, Buffer.concat([iv, cipher.getAuthTag(), body]));
console.log(`Wrote ${output} (${body.length + 28} bytes)`);
