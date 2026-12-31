import { useState } from "react";
import { login } from "../api.js";
import { lastPhoneStore } from "../queries.js";
import { startSession } from "../session.js";
import { CodeInput } from "../shared/CodeInput.jsx";
import { Button, Field, Note } from "../shared/controls.jsx";
import { cleanPhone, digitsOnly } from "../shared/phone.js";
import { useStore } from "../shared/store.js";
import { useAction } from "../shared/useAction.js";

export function SignIn({ notice }) {
  const lastPhone = useStore(lastPhoneStore);
  // A new last phone starts the form again with that number.
  return <Form key={lastPhone} lastPhone={lastPhone} notice={notice} />;
}

function Form({ lastPhone, notice }) {
  const [phone, setPhone] = useState(lastPhone);
  const [pin, setPin] = useState("");
  const { run, isBusy, error, setError } = useAction();
  const isReady = phone.length === 11 && pin.length === 4;

  async function open() {
    const { token } = await login(phone, pin);
    startSession(token, phone);
  }

  async function submit(event) {
    event.preventDefault();
    if (isReady && !(await run(open))) setPin("");
  }

  return (
    <form className="grid gap-4 overflow-y-auto px-5 py-5" onSubmit={submit} noValidate>
      {notice && <Note isBad>{notice}</Note>}
      <p className="text-[14px]/[20px] text-secondary">Sign the phone in with the customer’s wallet number and PIN.</p>
      <Field id="sms-phone" type="tel" label="Mobile number" placeholder="0100 000 0000" value={phone}
        onChange={(text) => { setPhone(digitsOnly(cleanPhone(text)).slice(0, 11)); setError(""); }} />
      <CodeInput id="sms-pin" label="4-digit PIN" length={4} isSecret value={pin}
        onChange={(value) => { setPin(value); setError(""); }} />
      {error && <Note isBad>{error}</Note>}
      <Button type="submit" isReady={isReady} disabled={isBusy}>Open messages</Button>
    </form>
  );
}
