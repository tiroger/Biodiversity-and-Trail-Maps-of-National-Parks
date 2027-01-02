"use client";

import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";

import { ask } from "@/lib/account";
import { countFinds, journal, useJournal } from "@/lib/journal";
import { afterLeaving } from "@/lib/leaving";
import { pendingCode } from "@/lib/pending-code";
import { showTyping } from "@/lib/typing";
import { CloseButton } from "./CloseButton";

/** Opens the family sign-in. Shown only on a site that has accounts, while the family is signed in or out. */
export function AccountLink({ when }: { when: "in" | "out" }) {
  const { account } = useJournal();
  if (account !== when) return null;
  return <button type="button" className="quiet" onClick={() => journal.showAccount(true)}>{when === "in" ? "Family journal" : "Sign in"}</button>;
}

export function Account() {
  const { signing, account, silent } = useJournal();
  const asked = account === "out" || silent;
  // Back from the email with the code: the page was loaded again, and the window opens where it was.
  useEffect(() => {
    const pending = pendingCode.get();
    if (account === "in") pendingCode.forget();
    else if (asked && pending) journal.showAccount(true);
  }, [account, asked]);
  return signing && <AccountDialog />;
}

function AccountDialog() {
  const { account, shared } = useJournal();
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => showTyping(dialog.current!), []);
  const close = () => dialog.current?.close();
  return (
    <dialog id="account-dialog" ref={dialog} tabIndex={-1} aria-labelledby="account-title" onClose={(event) => { pendingCode.forget(); afterLeaving(event.currentTarget, () => journal.showAccount(false)); }}>
      {/* A tap beside the window does not close it: on a phone that happens by accident, and the code would be lost. */}
      {account === "in" && shared ? <SignedIn close={close} /> : <SignIn />}
      <CloseButton onClose={close} />{/* Last, so that the first field is the one ready to type in. */}
    </dialog>
  );
}

const OFFLINE = "Could not reach the family journal. Check your internet and try again.";
const WAIT = "Too many tries. Wait 15 minutes, then try again.";
const changes = (n: number) => `${n} change${n === 1 ? "" : "s"}`;

function SignIn() {
  const { unsent } = useJournal();
  const [before] = useState(pendingCode.get);
  const [email, setEmail] = useState(before?.email ?? "");
  const [sent, setSent] = useState<"email" | "terminal" | null>(before?.sent ?? null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const emailField = useRef<HTMLInputElement>(null);
  const codeField = useRef<HTMLInputElement>(null);
  const shown = useRef(sent);
  useLayoutEffect(() => {
    if (shown.current === sent) return;
    shown.current = sent;
    (sent ? codeField : emailField).current!.focus();
  }, [sent]);

  async function run(event: FormEvent, action: () => Promise<string>) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    setProblem(await action());
    setBusy(false);
  }
  const askForCode = async () => {
    const { status, body } = await ask<{ codesBy?: "email" | "terminal" }>("account/code", "POST", { email });
    if (body?.codesBy) { setSent(body.codesBy); pendingCode.keep({ email, sent: body.codesBy }); }
    return body?.codesBy ? "" : status === 429 ? WAIT : status === 400 ? "Check the email address." : OFFLINE;
  };
  const signIn = async (code: string) => {
    const { status, body } = await ask<{ account?: string }>("account", "POST", { email, code });
    if (body?.account === "in") {
      pendingCode.forget();
      return await journal.join() ? "" : OFFLINE;
    }
    return status === 429 ? WAIT : status === 403 ? "This address does not belong to a family yet." : status === 400 ? "That code did not work. Check it, or get a new one." : OFFLINE;
  };

  // One form for both steps. A phone only opens its keyboard for a tap, and passes it on only from a field that is still there.
  return (
    <form className="stack" onSubmit={(event) => {
      if (!sent) { emailField.current!.focus(); return void run(event, askForCode); }
      const code = codeField.current!.value.replace(/\D/g, "");
      void run(event, () => signIn(code));
    }}>
      <h2 id="account-title">{sent ? "Type your code" : "Family sign-in"}</h2>
      {!sent && <p>One journal on all your devices. A grown-up signs in once on each.</p>}
      {!sent && unsent.length > 0 && <p>{changes(unsent.length)} on this device will be sent after you sign in.</p>}
      {sent === "email" && <p>If {email} belongs to your family, a code is on its way. Check your spam folder too.</p>}
      {sent === "terminal" && <p>The code is on the computer that runs this site, in the terminal window where it was started.</p>}
      {sent && <label className="field">Code
        <input ref={codeField} className="code" name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="\s*(\d\s*){6,8}" title="6 to 8 digits" maxLength={12} />
      </label>}
      <label className={sent ? "visually-hidden" : "field"} aria-hidden={sent ? true : undefined}>A grown-up&rsquo;s email
        <input ref={emailField} type="email" name="email" required maxLength={200} autoComplete="email" tabIndex={sent ? -1 : undefined} value={email} onChange={(event) => { if (!busy && !sent) setEmail(event.currentTarget.value); }} />
      </label>
      <p role="alert" hidden={!problem}>{problem}</p>
      <div className="actions">
        <button className="sun" type="submit" disabled={busy}>{sent ? "Sign in" : "Get a code"}</button>
        {sent && <button className="quiet" type="button" disabled={busy} onClick={(event) => run(event, askForCode)}>Send a new code</button>}
        {sent && <button className="quiet" type="button" onClick={() => { pendingCode.forget(); setSent(null); setProblem(""); }}>Change the email</button>}
      </div>
    </form>
  );
}

function SignedIn({ close }: { close: () => void }) {
  const { unsent } = useJournal();
  const [mine, setMine] = useState(journal.own);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const names = mine.flatMap((record) => (record.type === "member" ? [record.nickname] : []));
  const finds = countFinds(mine);

  async function signOut(everywhere: boolean) {
    setBusy(true);
    setProblem("");
    await journal.sync();
    const left = journal.waiting();
    if (!left || confirm(`${changes(left)} could not be sent yet. Sign out and lose ${left === 1 ? "it" : "them"}?`)) {
      const { body } = await ask<{ account?: string }>("account", "DELETE", { everywhere });
      if (body?.account === "out") { journal.leave(); return close(); }
      setProblem(OFFLINE);
    }
    setBusy(false);
  }
  return (
    <div className="stack">
      <h2 id="account-title">Family journal</h2>
      <p>This device shares the family&rsquo;s journal. {unsent.length ? `${changes(unsent.length)} will be sent when you are back online.` : "Everything is saved."}</p>
      {names.length > 0 && (
        <div className="stack own">
          <p>This device also has its own journal for {new Intl.ListFormat("en").format(names)}, with {finds} find{finds === 1 ? "" : "s"}. Explorers with the same nickname are joined together.</p>
          <div className="actions"><button className="sun" type="button" onClick={() => { journal.bring(); setMine([]); }}>Add it to the family&rsquo;s</button></div>
        </div>
      )}
      <p role="alert" hidden={!problem}>{problem}</p>
      <div className="actions">
        <button className="quiet" type="button" disabled={busy} onClick={() => signOut(false)}>Sign out here</button>
        <button className="quiet" type="button" disabled={busy} onClick={() => { if (confirm("Sign this adult out on every device? Do this if a phone or tablet is lost.")) void signOut(true); }}>Sign out everywhere</button>
      </div>
    </div>
  );
}
