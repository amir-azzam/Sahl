import React, { useState } from "react";
import { Icon } from "../shared/icons.jsx";
import { getServer, login, setServer } from "./api.js";
import { Brand, Field } from "./ui.jsx";

export function Login({ onLogin }) {
  const [showPassword, setShowPassword] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setServer(form.get("server").trim());
    setIsBusy(true);
    setError("");
    try {
      await login(form.get("username").trim(), form.get("password"));
      onLogin();
    } catch (problem) {
      setError(problem.message);
      setIsBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="card" onSubmit={submit}>
        <Brand size={40} />
        <div>
          <h1>Admin login</h1>
          <p>Use your Django staff account.</p>
        </div>
        <Field id="username" label="Username" autoComplete="username" required autoFocus />
        <Field id="password" label="Password">
          <div className="pw">
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              className="pw-eye"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
            >
              <Icon name={showPassword ? "eyeOff" : "eye"} />
            </button>
          </div>
        </Field>
        {error && <div className="err">{error}</div>}
        <button className="btn btn-primary wide" disabled={isBusy}>Log in</button>
        <details>
          <summary>Server: {getServer()}</summary>
          <Field
            id="server"
            label="Server address"
            hint="Where Django runs, e.g. http://127.0.0.1:8000"
            defaultValue={getServer()}
          />
        </details>
      </form>
    </div>
  );
}
