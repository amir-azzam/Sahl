import React, { useRef, useState } from "react";
import { OrbitLogo } from "../shared/icons.jsx";
import { login, register } from "./api.js";
import { BackBar, Banner, Eyebrow, Field, Heading, PinBoxes, ThemeTile } from "./ui.jsx";

function Hero({ className = "" }) {
  return (
    <div className={`hero ${className}`}>
      <OrbitLogo />
      <Eyebrow>Zilo-Cash / Egypt</Eyebrow>
      <h1>Your money, simple<br />and safe.</h1>
      <p>Send, pay and manage your Egyptian pounds in one wallet.</p>
    </div>
  );
}

function AuthLayout({ children }) {
  return (
    <div className="auth">
      <aside className="auth-side"><Hero /></aside>
      <main className="auth-main shell">{children}</main>
    </div>
  );
}

function AuthTop({ app, title }) {
  return (
    <>
      <BackBar title={title} onBack={() => app.go("welcome")} className="mobile-only" />
      <div className="auth-top desktop-only">
        <span className="grow" />
        <ThemeTile app={app} />
      </div>
    </>
  );
}

export function Welcome({ app }) {
  return (
    <AuthLayout>
      <div className="page">
        <div className="tab-header">
          <span className="grow" />
          <ThemeTile app={app} />
        </div>
        <div className="spacer" />
        <Hero className="mobile-only" />
        <div className="desktop-only">
          <Eyebrow>Welcome</Eyebrow>
          <Heading title="Get started" sub="Log in or open a new wallet in a minute." />
        </div>
        <div className="spacer" />
      </div>
      <div className="bottom">
        <button className="btn btn-primary" onClick={() => app.go("login")}>Login</button>
        <button className="btn btn-secondary" onClick={() => app.go("register")}>
          Create account
        </button>
      </div>
    </AuthLayout>
  );
}

export function Login({ app }) {
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const pinInput = useRef();
  const isReady = phone.length === 11 && pin.length === 4 && !isBusy;

  function changePhone(value) {
    setPhone(value);
    if (value.length === 11) pinInput.current.focus();
  }

  async function submit(event) {
    event.preventDefault();
    if (!isReady) return;
    setIsBusy(true);
    setError("");
    try {
      await login(phone, pin);
      app.startSession();
    } catch (loginError) {
      setError(loginError.message);
      setPin("");
      setIsBusy(false);
    }
  }

  return (
    <AuthLayout>
      <form className="page" id="loginForm" onSubmit={submit} noValidate>
        <AuthTop app={app} title="Login" />
        <Eyebrow>Secure access</Eyebrow>
        <Heading title="Welcome back" sub="Enter your mobile number and PIN." />
        <Field
          id="phone"
          label="Mobile number"
          placeholder="010 1234 5678"
          mode="numeric"
          maxLength={11}
          value={phone}
          onChange={changePhone}
        />
        <PinBoxes id="pin" label="4-digit PIN" value={pin} onChange={setPin} inputRef={pinInput} />
        {error && <Banner>{error}</Banner>}
      </form>
      <div className="bottom">
        <button className="btn btn-primary" form="loginForm" disabled={!isReady}>Login</button>
        <p className="switch-auth">
          New to Zilo-Cash?{" "}
          <button type="button" className="link" onClick={() => app.go("register")}>
            Create account
          </button>
        </p>
      </div>
    </AuthLayout>
  );
}

export function Register({ app }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [repeatPin, setRepeatPin] = useState("");
  const [error, setError] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const isPhoneValid = phone.length === 11 && phone.startsWith("01");
  const isReady =
    name.trim() && isPhoneValid && pin.length === 4 && pin === repeatPin && !isBusy;

  function changePhone(value) {
    setPhone(value);
    setError("");
  }

  async function submit(event) {
    event.preventDefault();
    if (!isReady) return;
    setIsBusy(true);
    setError("");
    try {
      await register(name.trim(), phone, pin);
      await login(phone, pin);
      app.startSession();
      app.notify("Wallet created");
    } catch (registerError) {
      setError(registerError.message);
      setIsBusy(false);
    }
  }

  return (
    <AuthLayout>
      <form className="page" id="registerForm" onSubmit={submit} noValidate>
        <AuthTop app={app} title="Create account" />
        <Eyebrow>Secure access</Eyebrow>
        <Heading title="Set up your wallet" sub="Use your Egyptian mobile number." />
        <Field
          id="name"
          label="Full name"
          placeholder="Nour Ahmed"
          maxLength={100}
          value={name}
          onChange={setName}
        />
        <Field
          id="phone"
          label="Mobile number"
          placeholder="010 1234 5678"
          mode="numeric"
          maxLength={11}
          hint="11 digits, starting with 01."
          value={phone}
          onChange={changePhone}
        />
        <PinBoxes id="pin" label="4-digit PIN" value={pin} onChange={setPin} />
        <PinBoxes id="pin2" label="Confirm PIN" value={repeatPin} onChange={setRepeatPin} />
        {repeatPin.length === 4 && pin !== repeatPin && <Banner>The two PINs don't match.</Banner>}
        {error && <Banner>{error}</Banner>}
      </form>
      <div className="bottom">
        <button className="btn btn-primary" form="registerForm" disabled={!isReady}>
          Create account
        </button>
        <p className="switch-auth">
          Already have a wallet?{" "}
          <button type="button" className="link" onClick={() => app.go("login")}>Log in</button>
        </p>
      </div>
    </AuthLayout>
  );
}
