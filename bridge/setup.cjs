'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');
function validateSettings(data) {
 if (!data || typeof data.display_name !== 'string' || !data.display_name.trim() || data.display_name.trim().length > 60 || /[\x00-\x1f\x7f]/.test(data.display_name))
  throw new Error('Scegli un nome da 1 a 60 caratteri.');
 if (typeof data.workspace !== 'string' || !path.isAbsolute(data.workspace) || !fs.statSync(data.workspace).isDirectory())
  throw new Error('Scegli una cartella locale esistente.');
 try {
  if (typeof data.public_url !== 'string' || /[\s\\<>]/.test(data.public_url)) throw Error();
  const url = new URL(data.public_url), host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/' || url.port === '0' || !host ||
      (!net.isIP(host) && (host.length > 253 || !host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))))) throw Error();
  return {schema_version: 1, display_name: data.display_name.trim(), workspace: fs.realpathSync(data.workspace), public_url: url.origin};
 } catch (_) {throw new Error('Inserisci un indirizzo HTTPS valido, senza chiavi, credenziali o percorsi.');}
}
function createConfiguration(runtime, fields) {
 const data = validateSettings(fields), root = path.resolve(runtime), file = path.join(root, 'config.json');
 // The installation's parent is supplied by VS Code, never by a workspace setting.
 if (!fs.existsSync(root)) fs.mkdirSync(root, {recursive: true, mode: 0o700});
 const info = fs.lstatSync(root);
 if (!info.isDirectory() || info.isSymbolicLink() || fs.realpathSync(root) !== root || info.uid !== process.getuid())
  throw new Error('Cartella privata non valida.');
 let exists = false;
 try {fs.lstatSync(file); exists = true;} catch (error) {if (error.code !== 'ENOENT') throw error;}
 if (exists) throw new Error('Configurazione già presente: conservata.');
 fs.chmodSync(root, 0o700);
 const value = {...data, access_key: crypto.randomBytes(32).toString('base64url')};
 const fd = fs.openSync(file, 'wx', 0o600);
 try {fs.writeFileSync(fd, JSON.stringify(value, null, 2) + '\n');} finally {fs.closeSync(fd);}
 return value;
}
module.exports = {validateSettings, createConfiguration};
