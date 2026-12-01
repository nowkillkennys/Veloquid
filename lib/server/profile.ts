import { forOwner } from "./db";
import { open, seal, fingerprint } from "./encryption";
import { HttpError, onlyFields, uuid } from "./http";
import { parsePence } from "@/lib/domain/accounts";
export interface Profile {
  firstName: string;
  pronoun: string;
  salaryMinor: string | null;
  goal: string;
}
const context = (owner: string, version: number) =>
  `veloquid:profile:v1:${owner}:${version}`;
export async function readProfile(owner: string) {
  return forOwner(owner, async (c) => {
    const row = (
      await c.query("SELECT payload,version FROM profiles WHERE user_id=$1", [
        owner,
      ])
    ).rows[0];
    return row
      ? {
          version: row.version,
          profile: open<Profile>(row.payload, context(owner, row.version)),
        }
      : { version: 0, profile: null };
  });
}
function checked(value: unknown): Profile {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new HttpError(400, "Invalid profile");
  const input = value as Record<string, unknown>;
  onlyFields(input, ["firstName", "pronoun", "salary", "goal"]);
  if (typeof input.firstName !== "string" || input.firstName.length > 60)
    throw new HttpError(400, "Enter a name with up to 60 characters");
  if (
    typeof input.pronoun !== "string" ||
    !["", "He", "She", "Zhe (They)"].includes(input.pronoun)
  )
    throw new HttpError(400, "Choose a pronoun or skip this question");
  if (
    typeof input.goal !== "string" ||
    ![
      "",
      "Reduce my spending",
      "Save money",
      "Control my finances",
      "Other goal",
    ].includes(input.goal)
  )
    throw new HttpError(400, "Choose a goal or skip this question");
  let salaryMinor: string | null = null;
  if (input.salary !== "") {
    try {
      const pence = parsePence(input.salary);
      if (pence > 1000000000n) throw new Error();
      salaryMinor = pence.toString();
    } catch {
      throw new HttpError(
        400,
        "Enter a yearly salary from £0 to £10,000,000 with at most two decimal places",
      );
    }
  }
  return {
    firstName: input.firstName.trim(),
    pronoun: input.pronoun,
    salaryMinor,
    goal: input.goal,
  };
}
export async function saveProfile(
  owner: string,
  keyValue: unknown,
  input: Record<string, unknown>,
) {
  onlyFields(input, ["version", "profile"]);
  const key = uuid(keyValue);
  if (!Number.isSafeInteger(input.version) || Number(input.version) < 0)
    throw new HttpError(400, "A current profile version is required");
  const version = Number(input.version),
    profile = checked(input.profile),
    signature = fingerprint({
      action: "profile.save",
      owner,
      version,
      profile,
    });
  return forOwner(owner, async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      "profile:" + owner,
    ]);
    const receipt = (
      await c.query(
        "SELECT fingerprint,result FROM command_receipts WHERE user_id=$1 AND key=$2",
        [owner, key],
      )
    ).rows[0];
    if (receipt) {
      if (receipt.fingerprint !== signature)
        throw new HttpError(
          409,
          "The original profile save has different details. Reload before saving again.",
        );
      return receipt.result;
    }
    const row = (
      await c.query(
        "SELECT version FROM profiles WHERE user_id=$1 FOR UPDATE",
        [owner],
      )
    ).rows[0];
    if ((row?.version ?? 0) !== version)
      throw new HttpError(
        409,
        "Profile changed in another tab. Reload before saving again.",
      );
    const next = version + 1,
      payload = seal(profile, context(owner, next));
    await c.query(
      "INSERT INTO profiles(user_id,payload,version) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET payload=excluded.payload,version=excluded.version",
      [owner, JSON.stringify(payload), next],
    );
    const result = { action: "profile.save", version: next };
    await c.query(
      "INSERT INTO command_receipts(user_id,key,fingerprint,result) VALUES($1,$2,$3,$4)",
      [owner, key, signature, JSON.stringify(result)],
    );
    return result;
  });
}
