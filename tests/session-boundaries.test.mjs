import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import pg from 'pg';
import { hash, Algorithm } from '@node-rs/argon2';
const base = process.env.VERIFY_BASE_URL, origin = process.env.VERIFY_ORIGIN;
assert.ok(base && process.env.VERIFY_ADMIN_URL && origin === 'http://127.0.0.1:13033', 'Disposable verification environment required');
const admin = new pg.Pool({ connectionString: process.env.VERIFY_ADMIN_URL, max: 2 });
const password = 'Synthetic-Session-Verification-2026!';
let passwordHash;
before(async () => { passwordHash = await hash(password, { algorithm: Algorithm.Argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 }); });
after(() => admin.end());
async function fixture() {
 const id = randomUUID(), username = 'session.' + id.replaceAll('-', '');
 await admin.query('INSERT INTO app_users(id,username,password_hash) VALUES($1,$2,$3)', [id,username,passwordHash]);
 return { id, username };
}
async function request(path, { method = 'GET', cookie, owner, body, raw, key } = {}) {
 const response = await fetch(base + path, { method, redirect: 'manual', headers: {
  Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(owner ? { 'X-Veloquid-Owner': owner } : {}),
  ...(body !== undefined || raw !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(key ? { 'Idempotency-Key': key } : {}),
 }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
 const text = await response.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
 return { status: response.status, headers: response.headers, data };
}
async function login(f, supplied = password) { return request('/api/auth/login', { method: 'POST', body: { username: f.username, password: supplied } }); }
async function loggedIn() {
 const f = await fixture(), result = await login(f); assert.equal(result.status, 200);
 const cookie = result.headers.get('set-cookie').split(';')[0];
 const token = cookie.slice(cookie.indexOf('=') + 1);
 return { ...f, cookie, digest: createHash('sha256').update(token).digest('hex') };
}
async function denied(f) {
 const session = await request('/api/auth/session', { cookie: f.cookie });
 assert.equal(session.status,200); assert.equal(session.data.user,null);
 assert.equal((await request('/api/accounts',{cookie:f.cookie,owner:f.id})).status,401);
}

test('missing and malformed authentication deny protected reads and writes without records', async () => {
 const f = await fixture();
 for (const cookie of [undefined, 'veloquid_local_session=invalid', 'veloquid_local_session=' + 'x'.repeat(43)]) {
  await denied({ ...f, cookie });
  assert.equal((await request('/api/account-commands', { method: 'POST', cookie, owner: f.id, key: randomUUID(), body: { action: 'accounts.create', accounts: [] } })).status,401);
 }
 assert.equal((await admin.query('SELECT count(*)::int n FROM accounts WHERE user_id=$1',[f.id])).rows[0].n,0);
});

test('logout revokes old cookie in database and clears browser cookie', async () => {
 const f = await loggedIn();
 assert.equal((await request('/api/accounts',{cookie:f.cookie,owner:f.id})).status,200);
 const result = await request('/api/auth/logout',{method:'POST',cookie:f.cookie,body:{}});
 assert.equal(result.status,200); assert.match(result.headers.get('set-cookie'),/Max-Age=0/i);
 assert.equal((await admin.query('SELECT count(*)::int n FROM app_sessions WHERE token_hash=$1',[f.digest])).rows[0].n,0);
 await denied(f);
});

for (const [label, sql] of [
 ['idle beyond thirty minutes', "UPDATE app_sessions SET last_seen_at=now()-interval '31 minutes' WHERE token_hash=$1"],
 ['expired absolute lifetime', "UPDATE app_sessions SET expires_at=now()-interval '1 second' WHERE token_hash=$1"],
]) test(`${label} rejects session without reviving last_seen_at`,async()=>{
 const f=await loggedIn(); await admin.query(sql,[f.digest]);
 const before=(await admin.query('SELECT last_seen_at FROM app_sessions WHERE token_hash=$1',[f.digest])).rows[0].last_seen_at;
 await denied(f);
 const after=(await admin.query('SELECT last_seen_at FROM app_sessions WHERE token_hash=$1',[f.digest])).rows[0].last_seen_at;
 assert.equal(after.toISOString(),before.toISOString());
});

test('disabled user loses existing session access and cannot sign in again',async()=>{
 const f=await loggedIn();
 await admin.query('UPDATE app_users SET disabled=true WHERE id=$1',[f.id]);
 await denied(f);
 assert.equal((await login(f)).status,401);
 assert.equal((await admin.query('SELECT count(*)::int n FROM app_sessions WHERE user_id=$1',[f.id])).rows[0].n,1);
});

test('eight failed user attempts permitted, ninth and correct password blocked until window resets',async()=>{
 const f=await fixture();
 for(let n=0;n<8;n++) assert.equal((await login(f,'Synthetic-wrong-password')).status,401,`failed attempt ${n+1}`);
 assert.equal((await login(f,'Synthetic-wrong-password')).status,429);
 assert.equal((await login(f)).status,429);
 assert.equal((await admin.query('SELECT count(*)::int n FROM app_sessions WHERE user_id=$1',[f.id])).rows[0].n,0);
 const bucket='user:'+createHash('sha256').update(f.username).digest('hex');
 await admin.query("UPDATE login_limits SET started_at=now()-interval '16 minutes' WHERE bucket=$1",[bucket]);
 assert.equal((await login(f)).status,200);
 assert.equal((await admin.query('SELECT attempts FROM login_limits WHERE bucket=$1',[bucket])).rows[0].attempts,1);
});

test('oversized authenticated JSON receives 413 with no account or receipt writes',async()=>{
 const f=await loggedIn(),key=randomUUID();
 const result=await request('/api/account-commands',{method:'POST',cookie:f.cookie,owner:f.id,key,raw:JSON.stringify({action:'accounts.create',accounts:[{name:'x'.repeat(70000),kind:'current',balance:'1',provider:'Synthetic'}]})});
 assert.equal(result.status,413);
 assert.equal((await admin.query('SELECT count(*)::int n FROM accounts WHERE user_id=$1',[f.id])).rows[0].n,0);
 assert.equal((await admin.query('SELECT count(*)::int n FROM command_receipts WHERE user_id=$1 AND key=$2',[f.id,key])).rows[0].n,0);
});

test('oversized login JSON receives 413 without session or rate-limit writes',async()=>{
 const f=await fixture();
 const bucket='user:'+createHash('sha256').update(f.username).digest('hex');
 const result=await request('/api/auth/login',{method:'POST',raw:JSON.stringify({username:f.username,password:'x'.repeat(9000)})});
 assert.equal(result.status,413);
 assert.equal((await admin.query('SELECT count(*)::int n FROM app_sessions WHERE user_id=$1',[f.id])).rows[0].n,0);
 assert.equal((await admin.query('SELECT count(*)::int n FROM login_limits WHERE bucket=$1',[bucket])).rows[0].n,0);
});
