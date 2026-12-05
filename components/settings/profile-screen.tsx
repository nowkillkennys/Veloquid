"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { pendingProfileKey, readProfile, resolvePending, saveProfile, type ProfileAttempt } from "@/lib/client/profile";
import { EMPTY_PROFILE, GOALS, PRONOUNS, SALARY_ERROR, WIZARD_COPY, WIZARD_FIELDS, salaryValid, wizardAnswer, type ProfileForm } from "@/lib/settings/model";
import { Failed, Frame, Loading, Notes, btn, field, hint, lbl, primaryBtn } from "./frame";

const SAVED = "Profile saved to your workspace.";

/** Loads the saved profile; a retry key left over from an interrupted save is resolved first. */
function useProfile(userId: string) {
  const [state, setState] = useState<{ version: number; form: ProfileForm }>();
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const attempt = useRef<ProfileAttempt>({ current: null }).current;
  const refresh = useCallback(() => setTick((n) => n + 1), []);
  useEffect(() => {
    let alive = true;
    (async () => {
      const key = pendingProfileKey(userId);
      if (key) { try { await resolvePending(userId, attempt, key); } catch { /* the read below reports problems */ } }
      const res = await readProfile(userId);
      if (!alive) return;
      if (res.ok) { setState({ version: res.version, form: res.form }); setError(""); } else setError(res.message);
    })();
    return () => { alive = false; };
  }, [userId, tick, attempt]);
  return { state, error, refresh, attempt };
}

function Select({ id, label, value, options, blank, onChange }: { id: string; label: string; value: string; options: readonly string[]; blank: string; onChange: (v: string) => void }) {
  return (
    <div><label htmlFor={id} className={lbl}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={field}><option value="">{blank}</option>{options.map((o) => <option key={o} value={o}>{o}</option>)}</select></div>
  );
}

export function ProfileScreen({ userId, onNavigate }: { userId: string; onNavigate: (hash: string) => void }) {
  const { state, error, refresh, attempt } = useProfile(userId);
  const [form, setForm] = useState<ProfileForm>(EMPTY_PROFILE);
  const [seen, setSeen] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [bad, setBad] = useState("");
  if (state && seen !== state) { setSeen(state); setForm(state.form); }
  if (!state) return error ? <Failed message={error} retry={refresh} /> : <Loading label="Loading your profile" />;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !state) return;
    setNote(""); setBad("");
    if (!form.firstName.trim()) return setBad("Enter a name.");
    if (!salaryValid(form.salary.trim())) return setBad(SALARY_ERROR);
    setBusy(true);
    const res = await saveProfile(userId, state.version, { ...form, salary: form.salary.trim() }, attempt);
    setBusy(false);
    if (res.ok) setNote(SAVED); else setBad(res.message);
    if (res.ok || res.kind !== "failed") refresh(); // the saved answers (or the latest after a conflict) replace the form; a failed save keeps your edits
  }
  const set = (k: keyof ProfileForm) => (v: string) => setForm({ ...form, [k]: v });
  return (
    <Frame title="Profile" back="#settings" backLabel="Settings" onNavigate={onNavigate}>
      <form onSubmit={submit} noValidate className="flex max-w-md flex-col gap-4">
          <div><label htmlFor="pf-name" className={lbl}>Name</label>
            <input id="pf-name" value={form.firstName} maxLength={60} required autoComplete="given-name" onChange={(e) => set("firstName")(e.target.value)} className={field} /></div>
          <Select id="pf-pronoun" label="Pronoun" value={form.pronoun} options={PRONOUNS} blank="Prefer not to choose" onChange={set("pronoun")} />
          <div><label htmlFor="pf-salary" className={lbl}>Approximate yearly salary (£)</label>
            <input id="pf-salary" value={form.salary} inputMode="decimal" onChange={(e) => set("salary")(e.target.value)} className={field} /></div>
          <Select id="pf-goal" label="Financial goal" value={form.goal} options={GOALS} blank="Choose a goal" onChange={set("goal")} />
          <p className={hint}>Optional answers are saved to your encrypted Veloquid workspace. Nothing is sent to an external service.</p>
          <Notes note={note} bad={bad} />
          <button type="submit" disabled={busy} className={`${primaryBtn} self-start`}>{busy ? "Saving…" : "Save profile"}</button>
      </form>
      <button type="button" onClick={() => onNavigate("#profilewizard")} className={`${btn} self-start`}>Answer the profile questions</button>
    </Frame>
  );
}

export function ProfileWizardScreen({ userId, onNavigate }: { userId: string; onNavigate: (hash: string) => void }) {
  const { state, error, refresh, attempt } = useProfile(userId);
  const [form, setForm] = useState<ProfileForm>(EMPTY_PROFILE);
  const [seen, setSeen] = useState<unknown>();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState("");
  if (state && seen !== state) { setSeen(state); setForm(state.form); }
  if (!state) return error ? <Failed message={error} retry={refresh} /> : <Loading label="Loading your profile" />;
  async function advance(skip: boolean) {
    if (busy || !state) return;
    setBad("");
    const res = wizardAnswer(form, step, form[WIZARD_FIELDS[step]], skip);
    if (res.error) return setBad(res.error);
    setForm(res.form);
    if (step < 3) { setStep(step + 1); return; }
    setBusy(true);
    const saved = await saveProfile(userId, state.version, res.form, attempt);
    setBusy(false);
    if (saved.ok) { onNavigate("#profile"); return; }
    setBad(saved.message);
    if (saved.kind !== "failed") refresh();
  }
  const key = WIZARD_FIELDS[step];
  const set = (v: string) => setForm({ ...form, [key]: v });
  return (
    <Frame title="About you" back="#settings" backLabel="Settings" onNavigate={onNavigate}>
      <form onSubmit={(e) => { e.preventDefault(); void advance(false); }} noValidate className="flex max-w-md flex-col gap-4">
          <p className={hint}>Question {step + 1} of 4</p>
          <h2 className="m-0 text-lg font-semibold">{WIZARD_COPY[step]}</h2>
          {step === 0 && <p className={hint}>If you tell us a bit about yourself we can personalise your experience</p>}
          {step === 0 && <div><label htmlFor="wz-first" className={lbl}>First name</label><input id="wz-first" value={form.firstName} maxLength={60} autoComplete="given-name" onChange={(e) => set(e.target.value)} className={field} /></div>}
          {step === 1 && <Select id="wz-pronoun" label="Pronoun" value={form.pronoun} options={PRONOUNS} blank="Prefer not to choose" onChange={set} />}
          {step === 2 && <div><label htmlFor="wz-salary" className={lbl}>Approximate yearly salary (£)</label><input id="wz-salary" value={form.salary} inputMode="decimal" onChange={(e) => set(e.target.value)} className={field} /></div>}
          {step === 3 && <Select id="wz-goal" label="Financial goal" value={form.goal} options={GOALS} blank="Choose a goal" onChange={set} />}
          <p className={hint}>Every question is optional. Finish saves these optional answers to your encrypted Veloquid workspace. Nothing is sent to an external service.</p>
          <Notes bad={bad} />
          <div className="flex items-center justify-end gap-6">
            {step > 0 && <button type="button" disabled={busy} onClick={() => { setBad(""); setStep(step - 1); }} className={btn}>Back</button>}
            <button type="button" disabled={busy} onClick={() => void advance(true)} className={btn}>Skip</button>
            <button type="submit" disabled={busy} className={primaryBtn}>{step === 3 ? (busy ? "Saving…" : "Finish") : "Next"}</button>
          </div>
      </form>
    </Frame>
  );
}
