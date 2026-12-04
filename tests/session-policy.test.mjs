import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadTs} from './helpers/load-ts.mjs';
const p=loadTs('lib/server/session-policy.ts');
const MIN=60_000,DAY=86_400_000,t0=1_000_000_000_000;
test('idle math: 30 minutes normally, 30 days when remembered',()=>{
  const s=r=>({remember:r,createdAtMs:t0,lastSeenMs:t0});
  assert.equal(p.sessionLive(s(false),t0+29*MIN),true);
  assert.equal(p.sessionLive(s(false),t0+31*MIN),false);
  assert.equal(p.sessionLive(s(true),t0+29*DAY),true);
  assert.equal(p.sessionLive(s(true),t0+31*DAY),false);
});
test('absolute lifetime: 8 hours normally, 90 days remembered, even with recent activity',()=>{
  assert.equal(p.sessionLive({remember:false,createdAtMs:t0,lastSeenMs:t0+9*3600_000-MIN},t0+9*3600_000),false);
  assert.equal(p.sessionLive({remember:true,createdAtMs:t0,lastSeenMs:t0+91*DAY-MIN},t0+91*DAY),false);
  assert.equal(p.sessionLive({remember:true,createdAtMs:t0,lastSeenMs:t0+89*DAY},t0+89*DAY+MIN),true);
  assert.equal(p.cookieMaxAgeSeconds(false),8*3600);assert.equal(p.cookieMaxAgeSeconds(true),90*86400);
});
test('only GET with the background header skips the touch',()=>{
  const r=(method,h)=>new Request('http://x/api/a',{method,headers:h});
  assert.equal(p.touchesSession(r('GET',{'X-Veloquid-Background':'true'})),false);
  assert.equal(p.touchesSession(r('GET',{})),true);
  assert.equal(p.touchesSession(r('GET',{'X-Veloquid-Background':'false'})),true);
  assert.equal(p.touchesSession(r('POST',{'X-Veloquid-Background':'true'})),true);
});
test('every polled GET route and shared helpers authenticate through touchesSession',()=>{
  for(const f of ['app/api/planner/route.ts','app/api/preferences/route.ts','app/api/budgets/route.ts','app/api/ledger/route.ts','app/api/accounts/route.ts','app/api/tags/route.ts','lib/server/monzo/http.ts','lib/server/insights/request.ts','app/api/auth/session/route.ts']){
    const s=readFileSync(f,'utf8');assert.match(s,/touchesSession\(/,f);
    if(!f.includes('accounts'))assert.doesNotMatch(s,/requireUser\(\)/,f+' touches unconditionally');
  }
});
test('login validates remember strictly and stores only the server-side flag',()=>{
  const route=readFileSync('app/api/auth/login/route.ts','utf8'),auth=readFileSync('lib/server/auth.ts','utf8');
  assert.match(route,/\["username", "password", "remember"\]/);
  assert.match(auth,/typeof remember !== "boolean"/);
  assert.match(auth,/s\.remember THEN interval '30 days' ELSE interval '30 minutes'/);
  assert.match(auth,/INSERT INTO app_sessions\(token_hash,user_id,expires_at,remember\)/);
  assert.match(readFileSync('migrations/016-session-remember.sql','utf8'),/ADD COLUMN IF NOT EXISTS remember boolean NOT NULL DEFAULT false/);
});
test('password change and sign-out delete sessions without regard to remember',()=>{
  const auth=readFileSync('lib/server/auth.ts','utf8');
  assert.match(auth,/DELETE FROM app_sessions WHERE user_id=\$1/);
  assert.match(auth,/DELETE FROM app_sessions WHERE token_hash=\$1/);
  assert.doesNotMatch(auth,/DELETE FROM app_sessions[^"`]*remember/);
});
