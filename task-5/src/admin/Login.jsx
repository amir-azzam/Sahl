import { useState } from "react";
import { Button, Field, Note, TextButton } from "../shared/controls.jsx";
import { Wordmark } from "../shared/icons.jsx";
import { useAction } from "../shared/useAction.js";
import { getServer, login, setServer } from "./api.js";
import { go } from "./route.js";
import { Panel } from "./ui.jsx";

export function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [server, setServerText] = useState(getServer);
  const [isPasswordShown, setIsPasswordShown] = useState(false);
  const { run, isBusy, error } = useAction();

  async function submit(event) {
    event.preventDefault();
    setServer(server.trim());
    if (await run(() => login(username.trim(), password))) go("overview");
  }

  return (
    <main className="grid min-h-screen place-items-center p-6">
      <Panel className="w-full max-w-[400px] p-8">
        <form className="grid gap-5" onSubmit={submit}>
          <Wordmark />
          <div>
            <h1>Admin login</h1>
            <p className="mt-1 text-secondary">Use your Django staff account.</p>
          </div>
          <Field id="username" label="Username" autoComplete="username" required autoFocus value={username} onChange={setUsername} />
          <div className="grid gap-1">
            <Field id="password" label="Password" type={isPasswordShown ? "text" : "password"} autoComplete="current-password"
              required value={password} onChange={setPassword} />
            <TextButton className="justify-self-start" aria-pressed={isPasswordShown} onClick={() => setIsPasswordShown(!isPasswordShown)}>
              {isPasswordShown ? "Hide password" : "Show password"}
            </TextButton>
          </div>
          {error && <Note isBad>{error}</Note>}
          <Button type="submit" disabled={isBusy}>Log in</Button>
          <details className="text-[14px]/[20px] text-muted">
            <summary className="cursor-pointer py-2">Server: {server}</summary>
            <Field id="server" label="Server address" hint="Where Django runs, e.g. http://127.0.0.1:8000"
              value={server} onChange={setServerText} />
          </details>
        </form>
      </Panel>
    </main>
  );
}
