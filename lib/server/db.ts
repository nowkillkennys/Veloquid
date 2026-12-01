import { Pool, type PoolClient } from "pg";
let auth: Pool | undefined, finance: Pool | undefined;
function configuredPool(key: string, role: string) {
  const value = process.env[key];
  if (!value || new URL(value).username !== role)
    throw new Error("Database role configuration is invalid");
  return new Pool({
    connectionString: value,
    max: 4,
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
    idleTimeoutMillis: 30000,
  });
}
export const authDb = () =>
  (auth ??= configuredPool("VELOQUID_AUTH_DATABASE_URL", "veloquid_auth"));
export const financeDb = () =>
  (finance ??= configuredPool(
    "VELOQUID_FINANCE_DATABASE_URL",
    "veloquid_finance",
  ));
export async function forOwner<T>(
  owner: string,
  work: (c: PoolClient) => Promise<T>,
): Promise<T> {
  if (!/^[a-f0-9-]{36}$/i.test(owner))
    throw new Error("Invalid authenticated owner");
  const c = await financeDb().connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT set_config('app.user_id',$1,true)", [owner]);
    const result = await work(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
