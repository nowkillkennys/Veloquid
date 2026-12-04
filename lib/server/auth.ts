import { createHash, randomBytes } from "node:crypto";
import { verify } from "@node-rs/argon2";
import { cookies } from "next/headers";
import { authDb } from "./db";
import { removeAllPushSubscriptions } from "./push/storage";
import { HttpError, cookieName } from "./http";
import { absoluteLimitMs, IDLE_MINUTES, REMEMBER_IDLE_DAYS } from "./session-policy";
export const tokenHash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const DUMMY =
  "$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
let verifications = 0;
async function consumeLimits(username: string) {
  const c = await authDb().connect();
  let committed = false;
  try {
    await c.query("BEGIN");
    for (const [bucket, max] of [
      ["global", 100],
      ["user:" + tokenHash(username), 8],
    ] as const) {
      const row = (
        await c.query(
          `INSERT INTO login_limits(bucket,started_at,attempts) VALUES($1,now(),1) ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN login_limits.started_at<now()-interval '15 minutes' THEN 1 ELSE login_limits.attempts+1 END,started_at=CASE WHEN login_limits.started_at<now()-interval '15 minutes' THEN now() ELSE login_limits.started_at END RETURNING attempts`,
          [bucket],
        )
      ).rows[0];
      if (row.attempts > max) {
        await c.query("COMMIT");
        committed = true;
        throw new HttpError(429, "Too many sign-in attempts. Try again later.");
      }
    }
    await c.query("COMMIT");
    committed = true;
  } catch (e) {
    if (!committed) await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
export async function login(username: unknown, password: unknown, remember: unknown = false) {
  if (
    typeof remember !== "boolean" ||
    typeof username !== "string" ||
    typeof password !== "string" ||
    password.length > 1024
  )
    throw new HttpError(400, "Invalid sign-in details");
  const normalized = username.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(normalized))
    throw new HttpError(400, "Invalid sign-in details");
  await consumeLimits(normalized);
  if (verifications >= 2)
    throw new HttpError(429, "Sign-in busy. Try again shortly");
  verifications++;
  let user;
  let valid = false;
  try {
    user = (
      await authDb().query(
        "SELECT id,username,password_hash,disabled FROM app_users WHERE username=$1",
        [normalized],
      )
    ).rows[0];
    valid = await verify(user?.password_hash ?? DUMMY, password);
  } finally {
    verifications--;
  }
  if (!valid || !user || user.disabled)
    throw new HttpError(401, "Username or password is incorrect");
  const token = randomBytes(32).toString("base64url");
  await authDb().query(
    "INSERT INTO app_sessions(token_hash,user_id,expires_at,remember) VALUES($1,$2,now()+($3::int * interval '1 second'),$4)",
    [tokenHash(token), user.id, absoluteLimitMs(remember) / 1000, remember],
  );
  return { token, remember };
}
export async function currentUser(touch = true) {
  const token = (await cookies()).get(cookieName())?.value;
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const idle = `s.last_seen_at>now()-CASE WHEN s.remember THEN interval '${REMEMBER_IDLE_DAYS} days' ELSE interval '${IDLE_MINUTES} minutes' END`;
  const row = (
    await authDb().query(
      touch ? `UPDATE app_sessions s SET last_seen_at=now() FROM app_users u WHERE s.user_id=u.id AND s.token_hash=$1 AND s.expires_at>now() AND ${idle} AND NOT u.disabled RETURNING u.id,u.username,s.remember` : `SELECT u.id,u.username,s.remember FROM app_sessions s JOIN app_users u ON s.user_id=u.id WHERE s.token_hash=$1 AND s.expires_at>now() AND ${idle} AND NOT u.disabled`,
      [tokenHash(token)],
    )
  ).rows[0];
  return row ? { id: String(row.id), username: String(row.username), remember: row.remember === true } : null;
}
export async function requireUser(touch = true) {
  const user = await currentUser(touch);
  if (!user) throw new HttpError(401, "Sign in required");
  return user;
}
export async function logout(all = false) {
  const token = (await cookies()).get(cookieName())?.value;
  if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) {
    if (all) {
      // Signing out everywhere also stops pushes: delete the owner's device subscriptions first, so a failure leaves the user signed in to retry.
      const row = (await authDb().query("SELECT user_id FROM app_sessions WHERE token_hash=$1", [tokenHash(token)])).rows[0];
      if (row) await removeAllPushSubscriptions(String(row.user_id));
    }
    await authDb().query(
      all
        ? "DELETE FROM app_sessions WHERE user_id=(SELECT user_id FROM app_sessions WHERE token_hash=$1)"
        : "DELETE FROM app_sessions WHERE token_hash=$1",
      [tokenHash(token)],
    );
  }
}

// Same local Argon2id policy as provisioning; no password is logged or retained.
export async function changePassword(
  owner: string,
  current: unknown,
  next: unknown,
) {
  if (
    typeof current !== "string" ||
    current.length > 1024 ||
    typeof next !== "string" ||
    next.length < 12 ||
    next.length > 128 ||
    next === current
  )
    throw new HttpError(
      400,
      "Use a different new password with 12–128 characters",
    );
  await consumeLimits("password:" + owner);
  if (verifications >= 2)
    throw new HttpError(429, "Password service busy. Try again shortly");
  verifications++;
  let oldHash: string, newHash: string;
  try {
    const row = (
      await authDb().query(
        "SELECT password_hash,disabled FROM app_users WHERE id=$1",
        [owner],
      )
    ).rows[0];
    if (!row || row.disabled || !(await verify(row.password_hash, current)))
      throw new HttpError(400, "Current password is incorrect");
    oldHash = row.password_hash;
    const { hash } = await import("@node-rs/argon2");
    newHash = await hash(next, {
      algorithm: 2,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
      outputLen: 32,
    });
  } finally {
    verifications--;
  }
  const c = await authDb().connect();
  try {
    await c.query("BEGIN");
    const row = (
      await c.query(
        "SELECT password_hash,disabled FROM app_users WHERE id=$1 FOR UPDATE",
        [owner],
      )
    ).rows[0];
    if (!row || row.disabled || row.password_hash !== oldHash)
      throw new HttpError(
        409,
        "Password changed. Sign in again before retrying.",
      );
    await c.query("UPDATE app_users SET password_hash=$2 WHERE id=$1", [
      owner,
      newHash,
    ]);
    await c.query("DELETE FROM app_sessions WHERE user_id=$1", [owner]);
    // Separate database role/pool, so not the same transaction: done before COMMIT so a failure cancels the change.
    await removeAllPushSubscriptions(owner);
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
