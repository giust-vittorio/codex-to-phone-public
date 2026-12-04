'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {privateDirectory} = require('./connection.cjs');

const threadIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const maxChats = 100;

function localPath(home, file) {
 if (typeof file !== 'string' || !path.isAbsolute(file) || path.normalize(file) !== file ||
     path.extname(file) !== '.jsonl') throw Error('Expected a local Codex history file.');
 const sessions = path.join(home, 'sessions');
 const relative = path.relative(sessions, file);
 if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
  throw Error('History outside the local sessions directory.');
 }
 // A missing new rollout is allowed only below an existing, non-aliased parent.
 let directory = path.dirname(file);
 while (!fs.existsSync(directory) && directory !== home) directory = path.dirname(directory);
 if (fs.realpathSync(directory) !== directory) throw Error('History directory is an alias.');
 return file;
}

function inspectHistory(home, workspace, identity, file, previous) {
 localPath(home, file);
 if (fs.realpathSync(file) !== file) throw Error('History aliases are not accepted.');
 const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
 try {
  const stat = fs.fstatSync(fd);
  if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== process.getuid() || (stat.mode & 0o022) ||
      (previous && (stat.dev !== previous.dev || stat.ino !== previous.ino || stat.birthtimeMs !== previous.birth))) {
   throw Error('Unverified local history file.');
  }
  const buffer = Buffer.alloc(65536);
  const size = fs.readSync(fd, buffer, 0, buffer.length, 0);
  const end = buffer.subarray(0, size).indexOf(10);
  if (end < 0) throw Error('Missing local conversation metadata.');
  const entry = JSON.parse(buffer.subarray(0, end).toString('utf8'));
  const meta = entry?.payload;
  if (entry?.type !== 'session_meta' || !threadIdPattern.test(meta?.id || '') ||
      meta.cwd !== workspace || !['vscode','cli'].includes(meta.source || 'vscode') ||
      (previous && previous.id !== meta.id)) throw Error('Unverified local conversation.');
  return {id:meta.id, path:file, dev:stat.dev, ino:stat.ino, birth:stat.birthtimeMs};
 } finally {
  fs.closeSync(fd);
 }
}

function readSelection(runtime) {
 const file = path.join(privateDirectory(runtime), 'local-selection.json');
 let fd;
 try {
  fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
 } catch (error) {
  if (error.code === 'ENOENT') return [];
  throw error;
 }
 try {
  const stat = fs.fstatSync(fd);
  if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== process.getuid() || (stat.mode & 0o077) ||
      stat.size > 512 * 1024) throw Error('Unverified local selection.');
  const entries = JSON.parse(fs.readFileSync(fd, 'utf8'));
  if (!Array.isArray(entries) || entries.length > maxChats || new Set(entries.map(e => e?.id)).size !== entries.length ||
      entries.some(e => !e || !threadIdPattern.test(e.id || '') || typeof e.path !== 'string' ||
       !Number.isSafeInteger(e.dev) || !Number.isSafeInteger(e.ino) || !Number.isFinite(e.birth))) {
   throw Error('Unverified local selection.');
  }
  return entries;
 } finally {
  fs.closeSync(fd);
 }
}

function saveSelection(runtime, home, workspace, identity, files) {
 if (!Array.isArray(files) || files.length > maxChats) throw Error('Select up to 100 local chats.');
 const entries = files.map(file => inspectHistory(home, workspace, identity, file));
 if (new Set(entries.map(entry => entry.id)).size !== entries.length) throw Error('Duplicate local chat.');
 const root = privateDirectory(runtime);
 const temporary = path.join(root, 'selection-' + crypto.randomUUID() + '.tmp');
 try {
  fs.writeFileSync(temporary, JSON.stringify(entries), {mode:0o600, flag:'wx'});
  fs.renameSync(temporary, path.join(root, 'local-selection.json'));
 } finally {fs.rmSync(temporary, {force:true});}
}

module.exports = {inspectHistory, localPath, readSelection, saveSelection, threadIdPattern};
