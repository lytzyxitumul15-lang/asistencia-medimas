const crypto = require('crypto');

// Sin 0/O/1/l/I para que sea fácil de dictar o copiar
const ALFABETO = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generarTemporal(largo = 14) {
  let s = '';
  for (let i = 0; i < largo; i += 1) s += ALFABETO[crypto.randomInt(ALFABETO.length)];
  return s;
}

module.exports = { generarTemporal, ALFABETO };
