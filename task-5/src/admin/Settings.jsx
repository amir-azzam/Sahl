import { useState } from "react";
import { Button, Field, LINK } from "../shared/controls.jsx";
import { changeServer, getServer, logout } from "./api.js";
import { notify } from "./uiState.js";
import { PageTop, Panel } from "./ui.jsx";

export function Settings() {
  const [server, setServerText] = useState(getServer);

  // A new server ends this login, so the login page shows next.
  async function save() {
    await changeServer(server);
    setServerText(getServer());
    notify("Server saved");
  }

  return (
    <>
      <PageTop title="Settings" sub="Panel settings for this browser." />
      <Panel className="grid max-w-[560px] gap-4 p-6">
        <Field id="server" label="Server address" hint="The Django API. Saving another address logs you out."
          value={server} onChange={setServerText} />
        <Button className="justify-self-start" onClick={save}>Save</Button>
      </Panel>
      <Panel className="grid max-w-[560px] justify-items-start gap-2 p-6">
        <h2>Staff accounts</h2>
        <p className="text-secondary">Users, staff accounts and passwords are managed in the built-in Django admin.</p>
        <a className={LINK} href={`${getServer()}/admin/`} target="_blank" rel="noopener">Open Django admin</a>
      </Panel>
      <Button look="quiet" className="justify-self-start" onClick={logout}>Log out</Button>
    </>
  );
}
