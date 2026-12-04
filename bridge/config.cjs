'use strict';
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const {privateDirectory} = require('./connection.cjs');
function loadConfiguration(runtime) {
 try {
  const root = privateDirectory(runtime), file = path.join(root, 'config.json'), info = fs.lstatSync(file);
  if (!info.isFile() || info.isSymbolicLink() || info.uid !== process.getuid() || (info.mode & 0o077) || info.size > 16384)
   throw new Error();
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!data || data.schema_version !== 1 || typeof data.display_name !== 'string' ||
      !data.display_name.trim() || data.display_name.length > 60 ||
      typeof data.access_key !== 'string' || !/^[A-Za-z0-9_-]{40,}$/.test(data.access_key) ||
      typeof data.workspace !== 'string' || !path.isAbsolute(data.workspace) ||
      !fs.statSync(data.workspace).isDirectory() || typeof data.public_url !== 'string') throw new Error();
  const url = new URL(data.public_url);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      !url.hostname || /[\s\\<>]/.test(data.public_url)) throw new Error();
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!net.isIP(host) && (!host || host.length > 253 || !host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)))) throw new Error();
  if (Object.keys(data).some(key => !['schema_version', 'display_name', 'access_key', 'workspace', 'public_url'].includes(key))) throw new Error();
  // Fixed per-installation socket; a config file cannot redirect the client to another installation.
  return Object.freeze({...data,public_url:url.origin, runtime: root, endpoint: path.join(root, 'codex.sock')});
 } catch (_) {throw new Error('Local configuration invalid or not private.');}
}
module.exports = {loadConfiguration};
