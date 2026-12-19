// Gera seed.sql com o seu PIN (em hash).
// Uso: node scripts/definir-pin.mjs 123456
import { writeFileSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';

const pin = process.argv[2] || '';
if (!/^\d{4,8}$/.test(pin)) {
  console.error('Uso: node scripts/definir-pin.mjs <pin de 4 a 8 dígitos>');
  process.exit(1);
}

const salt = crypto.getRandomValues(new Uint8Array(16));
const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 10000, hash: 'SHA-256' }, chave, 256);
const hex = (b) => Buffer.from(b).toString('hex');

writeFileSync('seed.sql',
  `INSERT OR REPLACE INTO config (chave, valor) VALUES ('pin_hash', '${hex(bits)}');\n` +
  `INSERT OR REPLACE INTO config (chave, valor) VALUES ('pin_salt', '${hex(salt)}');\n`, 'utf8');
console.log('PIN salvo em seed.sql');
