import { useRef, useState } from "react";
import { Button, Field, Note, TextButton, ThemeButton } from "../shared/controls.jsx";
import { CodeInput } from "../shared/CodeInput.jsx";
import { Wordmark } from "../shared/icons.jsx";
import { cleanPhone, digitsOnly } from "../shared/phone.js";
import { useAction } from "../shared/useAction.js";
import * as api from "./api.js";
import { BackLink, PageHead } from "./ui.jsx";

const readPhone = (text) => digitsOnly(cleanPhone(text)).slice(0, 11);

function AuthPage({ app, children }) {
  return (
    <>
      <header className="flex items-center justify-between px-8 py-6 max-[941px]:px-5 max-[941px]:py-2">
        <Wordmark />
        <ThemeButton theme={app.theme} onClick={app.toggleTheme}
          className="grid size-11 place-items-center rounded-full text-secondary hover:bg-raised" />
      </header>
      <main className="mx-auto grid w-full max-w-[420px] gap-5 px-5 pt-12 pb-12 max-[941px]:pt-6">{children}</main>
    </>
  );
}

export function Welcome({ app }) {
  return (
    <AuthPage app={app}>
      <PageHead title="Welcome to Sahl" sub="Your wallet for EGP payments." />
      <Button onClick={() => app.go("login")}>Log in</Button>
      <Button look="quiet" onClick={() => app.go("register")}>Create account</Button>
    </AuthPage>
  );
}

export function Login({ app }) {
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const { run, isBusy, error, setError } = useAction();
  const pinInput = useRef(null);
  const isReady = phone.length === 11 && pin.length === 4;

  function changePhone(text) {
    const nextPhone = readPhone(text);
    setPhone(nextPhone);
    if (nextPhone.length === 11 && phone.length < 11) pinInput.current.focus();
  }

  function changePin(nextPin) {
    setPin(nextPin);
    setError("");
  }

  async function submit(event) {
    event.preventDefault();
    if (!isReady) return;
    let token;
    if (await run(async () => ({ token } = await api.login(phone, pin)))) app.startSession(token);
    else setPin("");
  }

  return (
    <AuthPage app={app}>
      <form className="grid gap-5" onSubmit={submit} noValidate>
        <div>
          <BackLink label="Welcome" onClick={() => app.go("welcome")} />
          <PageHead title="Log in" />
        </div>
        <Field id="phone" label="Mobile number" placeholder="0100 000 0000" inputMode="numeric" value={phone} onChange={changePhone} />
        <CodeInput id="pin" label="4-digit PIN" length={4} isSecret value={pin} onChange={changePin} ref={pinInput} />
        {error && <Note isBad>{error}</Note>}
        <Button type="submit" isReady={isReady} disabled={isBusy}>{isBusy ? "One moment…" : "Log in"}</Button>
        <p className="text-secondary">
          New here? <TextButton onClick={() => app.go("register")}>Create account</TextButton>
        </p>
      </form>
    </AuthPage>
  );
}

export function Register({ app }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [repeatPin, setRepeatPin] = useState("");
  const { run, isBusy, error, setError } = useAction();
  const isPhoneWrong = phone.length > 1 && !phone.startsWith("01");
  const isDifferent = repeatPin.length === 4 && pin !== repeatPin;
  const isReady =
    Boolean(name.trim()) && phone.length === 11 && !isPhoneWrong && pin.length === 4 && pin === repeatPin;

  function changePhone(text) {
    setPhone(readPhone(text));
    setError("");
  }

  async function submit(event) {
    event.preventDefault();
    if (!isReady) return;
    let token;
    const isMade = await run(async () => {
      await api.register(name.trim(), phone, pin);
      ({ token } = await api.login(phone, pin));
    });
    if (!isMade) return;
    app.startSession(token);
    app.notify("Wallet created");
  }

  return (
    <AuthPage app={app}>
      <form className="grid gap-5" onSubmit={submit} noValidate>
        <div>
          <BackLink label="Welcome" onClick={() => app.go("welcome")} />
          <PageHead title="Create account" />
        </div>
        <Field id="name" label="Full name" placeholder="Ahmed Hassan" maxLength={100} value={name} onChange={setName} />
        <Field id="phone" label="Mobile number" placeholder="0100 000 0000" inputMode="numeric"
          hint="11 digits, starting with 01." error={isPhoneWrong ? "The number has to start with 01" : ""}
          value={phone} onChange={changePhone} />
        <CodeInput id="pin" label="Choose a 4-digit PIN" length={4} isSecret value={pin} onChange={setPin} />
        <CodeInput id="repeat-pin" label="The same PIN again" length={4} isSecret value={repeatPin} onChange={setRepeatPin}
          error={isDifferent ? "The two PINs are not the same" : ""} />
        {error && <Note isBad>{error}</Note>}
        <Button type="submit" isReady={isReady} disabled={isBusy}>{isBusy ? "One moment…" : "Create account"}</Button>
        <p className="text-secondary">
          Already have a wallet? <TextButton onClick={() => app.go("login")}>Log in</TextButton>
        </p>
      </form>
    </AuthPage>
  );
}
