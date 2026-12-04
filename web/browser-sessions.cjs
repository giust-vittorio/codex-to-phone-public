'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const COOKIE_NAME = 'codex_phone_session';
const SESSION_SECONDS = 365 * 24 * 60 * 60;
const TOKEN_PATTERN = /^[a-zA-Z0-9_-]{43}$/;

function browserSessions(bridge) {
 const file = path.join(bridge.runtime, 'browser-sessions.json');
 const digest = (token, accessKey) => crypto.createHmac('sha256', accessKey).update(token).digest('hex');
 const read = () => bridge.readLocal(file, {});
 function save(sessions) {
  const temporary = file + '.' + crypto.randomUUID() + '.tmp';
  try {
   fs.writeFileSync(temporary, JSON.stringify(sessions), {mode:0o600, flag:'wx'});
   fs.renameSync(temporary, file);
  } finally {
   fs.rmSync(temporary, {force:true});
  }
 }
 return {
  valid(token, key) {
   return TOKEN_PATTERN.test(token) && Number(read()[digest(token, key)]) > Date.now();
  },
  issue(token, key) {
   const now = Date.now();
   const entries = Object.entries(read()).filter(([,expires]) => Number(expires) > now);
   const sessions = Object.fromEntries(entries.sort((a,b) => b[1]-a[1]).slice(0,99));
   if (!TOKEN_PATTERN.test(token) || !sessions[digest(token,key)]) token = crypto.randomBytes(32).toString('base64url');
   sessions[digest(token,key)] = now + SESSION_SECONDS * 1000;
   save(sessions);
   return token;
  },
  revoke(token, key) {
   if (!TOKEN_PATTERN.test(token)) return;
   const sessions = read();
   const id = digest(token,key);
   if (Object.hasOwn(sessions,id)) {
    delete sessions[id];
    save(sessions);
   }
  },
 };
}

function readCookie(header) {
 const values = (header || '').split(';').map(value => value.trim()).filter(value => value.startsWith(COOKIE_NAME+'='));
 return values.length === 1 ? values[0].slice(COOKIE_NAME.length+1) : '';
}

function sessionCookie(token, secure) {
 return COOKIE_NAME+'='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+(token?SESSION_SECONDS:0)+(secure?'; Secure':'');
}

module.exports = {browserSessions, readCookie, sessionCookie};
