// Cifra y descifra los informes con Web Crypto, la misma API que usa el navegador:
// AES-256-GCM con clave derivada por PBKDF2-SHA256. Sal (16 bytes) e IV (12 bytes)
// aleatorios en cada cifrado. Lee un JSON por la entrada estándar (así la contraseña
// no aparece en la lista de procesos) y escribe el resultado en la salida estándar.
//
//   {"modo":"cifrar","pass":"…","texto":"…","iter":600000}
//     -> {"alg":"AES-GCM","iter":600000,"salt":"…","iv":"…","datos":"…"}
//   {"modo":"descifrar","pass":"…","entrada":{…}}  -> {"texto":"…"}
import { webcrypto as wc } from "node:crypto";

const MARCA = "PULSO1\n";
const b64 = u => Buffer.from(u).toString("base64");
const unb64 = s => new Uint8Array(Buffer.from(s, "base64"));

async function clave(pass, salt, iter, usos) {
  const km = await wc.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
  return wc.subtle.deriveKey({ name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" }, km, { name: "AES-GCM", length: 256 }, false, usos);
}

let raw = "";
for await (const c of process.stdin) raw += c;
const p = JSON.parse(raw);
if (p.modo === "cifrar") {
  const iter = p.iter || 600000;
  if (iter < 300000) throw new Error("iter debe ser al menos 300000");
  const salt = wc.getRandomValues(new Uint8Array(16)), iv = wc.getRandomValues(new Uint8Array(12));
  const k = await clave(p.pass, salt, iter, ["encrypt"]);
  const ct = await wc.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(MARCA + p.texto));
  process.stdout.write(JSON.stringify({ alg: "AES-GCM", iter, salt: b64(salt), iv: b64(iv), datos: b64(new Uint8Array(ct)) }));
} else if (p.modo === "descifrar") {
  const e = p.entrada;
  const k = await clave(p.pass, unb64(e.salt), e.iter, ["decrypt"]);
  const pt = await wc.subtle.decrypt({ name: "AES-GCM", iv: unb64(e.iv) }, k, unb64(e.datos));
  const t = new TextDecoder().decode(pt);
  if (!t.startsWith(MARCA)) throw new Error("contenido inesperado");
  process.stdout.write(JSON.stringify({ texto: t.slice(MARCA.length) }));
} else {
  throw new Error("modo desconocido");
}
