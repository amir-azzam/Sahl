import React, { useState } from "react";
import { Icon } from "../shared/icons.jsx";
import { getServer, setServer } from "./api.js";
import { Field, PageTop } from "./ui.jsx";

export function Settings({ admin }) {
  const [server, setServerText] = useState(getServer);

  function save() {
    setServer(server.trim());
    setServerText(getServer());
    admin.notify("Server saved");
  }

  return (
    <>
      <PageTop eyebrow="Account" title="Settings" sub="Panel settings for this browser." />
      <div className="card settings-card">
        <Field
          id="server"
          label="Server address"
          hint="The Django API. Run it with: python manage.py runserver 0.0.0.0:8000"
          value={server}
          onChange={(event) => setServerText(event.target.value)}
        />
        <div><button className="btn btn-primary" onClick={save}>Save</button></div>
      </div>
      <div className="card settings-card">
        <h2>Need more?</h2>
        <p>Users, staff accounts and passwords are managed in the built-in Django admin.</p>
        <div>
          <a className="btn btn-ghost" href={`${getServer()}/admin/`} target="_blank" rel="noopener">
            Open Django admin <Icon name="chevronRight" />
          </a>
        </div>
      </div>
      <div>
        <button className="btn btn-danger" onClick={admin.logout}>
          <Icon name="logout" /> Log out
        </button>
      </div>
    </>
  );
}
