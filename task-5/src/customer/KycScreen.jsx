// Verify ID. The full number and the photos go to Django. Later only the last 4 digits come back.
import { useCallback, useState } from "react";
import { Button, Field, LoadMessage, Note, Rows, TextButton } from "../shared/controls.jsx";
import { longDate, whenText } from "../shared/dates.js";
import { Icon } from "../shared/icons.jsx";
import { digitsOnly, toLatinDigits } from "../shared/phone.js";
import { PrivatePhoto } from "../shared/PrivatePhoto.jsx";
import { useQuery } from "../shared/query.js";
import { useAction } from "../shared/useAction.js";
import * as api from "./api.js";
import { kycView, openServices } from "./helpers.js";
import { kycQuery } from "./queries.js";
import { BackLink, Page, PageHead, Panel } from "./ui.jsx";

const PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp"];
const PHOTO_MAX = 5 * 1024 * 1024;
const REVIEW_NOTE = "Reviewed only by Sahl staff within 24 hours. After submission, only the last 4 digits appear in your app.";

export function KycScreen({ app }) {
  const { data: kyc, error } = useQuery(kycQuery);
  const view = kyc && kycView(kyc);

  return (
    <Page width="wide">
      <div>
        <BackLink label={app.backName} onClick={app.back} />
        <PageHead title={view?.title || "Verify ID"} sub={kyc && subtitle(app, kyc, view)} />
      </div>
      {!kyc ? <LoadMessage error={error} onRetry={() => kycQuery.reload()} /> : <State app={app} kyc={kyc} view={view} />}
    </Page>
  );
}

const deadlineText = (kyc) => kyc.kyc_deadline && longDate(new Date(kyc.kyc_deadline));

const pausedText = (app) =>
  `You can only ${openServices(app.card)}. Other services stay locked until we approve your National ID.`;

// The line under the title. A banner says it instead when there is one.
function subtitle(app, kyc, { view, banner }) {
  const deadline = deadlineText(kyc);
  if (view === "pending") {
    if (app.isLocked) return `While we review your National ID, you can ${openServices(app.card)}. Other services open after approval.`;
    return deadline
      ? `All wallet services stay open until ${deadline} while we review your National ID.`
      : "We are reviewing your National ID.";
  }
  if (banner) return "";
  if (view === "approved") return "All wallet services are open.";
  if (app.isLocked) return pausedText(app);
  return deadline
    ? `Upload your National ID by ${deadline}. After that, you can only ${openServices(app.card)}.`
    : "Send a photo of your National ID.";
}

function State({ app, kyc, view }) {
  if (view.view === "pending") return <Pending app={app} kyc={kyc} />;
  if (view.view === "approved") return <Approved app={app} kyc={kyc} banner={view.banner} />;
  return (
    <div className="grid gap-6">
      {view.banner && <Banner app={app} kyc={kyc} banner={view.banner} />}
      {view.view === "form" ? <IdForm app={app} /> : <p className="text-secondary">You can’t send a National ID now.</p>}
    </div>
  );
}

const BANNER = "flex gap-3.5 rounded-2xl border p-5";

function Banner({ app, kyc, banner }) {
  if (banner === "rejected") {
    const deadline = deadlineText(kyc);
    return (
      <div role="alert" className={`${BANNER} border-error/42 bg-error/5`}>
        <Icon name="alert" className="size-5 text-error" />
        <div>
          <h2>Your National ID was rejected</h2>
          {kyc.kyc_review_note && <p className="mt-1">{kyc.kyc_review_note}</p>}
          <p className="mt-1 text-secondary">
            {app.isLocked ? pausedText(app) : deadline ? `Upload it again by ${deadline} to keep all services.` : "Send a new photo."}
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className={`${BANNER} border-warning-line bg-warning`}>
      <Icon name="lock" className="size-5 text-on-warning" />
      <div>
        <h2>Your account is paused</h2>
        <p className="mt-1 text-secondary">{pausedText(app)}</p>
      </div>
    </div>
  );
}

// ---------- the form ----------

const COLUMNS = "grid gap-6 min-[1061px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]";
const SIDE_PANEL = "flex flex-col gap-5 p-7";
const CORNERS = [
  "top-[7%] left-[7%] rounded-tl-xl border-t-2 border-l-2",
  "top-[7%] right-[7%] rounded-tr-xl border-t-2 border-r-2",
  "right-[7%] bottom-[7%] rounded-br-xl border-r-2 border-b-2",
  "bottom-[7%] left-[7%] rounded-bl-xl border-b-2 border-l-2",
];

// One photo of the card. The preview address is freed when the photo changes or the page closes.
// isSlim: the low row for the back. Without it, the frame has the shape of an ID card.
function PhotoPicker({ id, label, photo, onPick, isSlim = false }) {
  const [error, setError] = useState("");
  const free = useCallback((image) => (image ? () => URL.revokeObjectURL(image.src) : undefined), []);

  function change(event) {
    const file = event.target.files[0];
    event.target.value = ""; // the same file can be chosen again
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) return setError("Use a PNG, JPEG or WEBP photo.");
    if (file.size > PHOTO_MAX) return setError("The photo must be 5 MB or smaller.");
    setError("");
    if (photo) URL.revokeObjectURL(photo.url);
    onPick({ file, url: URL.createObjectURL(file) });
  }

  const shape = isSlim
    ? "flex min-h-15 items-center gap-3.5 rounded-2xl px-5"
    : "grid aspect-[1.585] place-content-center justify-items-center gap-1 rounded-panel px-6 text-center";

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id}
        className={`relative grow cursor-pointer overflow-hidden border border-line bg-surface hover:bg-raised/50 has-focus-visible:outline-2 has-focus-visible:outline-accent ${shape}`}>
        <input id={id} type="file" accept={PHOTO_TYPES.join(",")} onChange={change} className="sr-only" />
        {photo && <img key={photo.url} ref={free} src={photo.url} alt={`${label} preview`} className="absolute inset-0 size-full bg-surface object-contain" />}
        {!photo && !isSlim && CORNERS.map((corner) => <i key={corner} aria-hidden="true" className={`absolute size-8 border-ink ${corner}`} />)}
        {photo ? (
          <span className="absolute right-3 bottom-2 flex items-center gap-2 rounded-full bg-raised px-3.5 py-2 text-[14px]/[20px] font-semibold">
            <Icon name="upload" /> Change
          </span>
        ) : (
          <>
            <Icon name={isSlim ? "upload" : "camera"} className={isSlim ? "size-5 text-secondary" : "mb-3 size-8"} />
            <span className={isSlim ? "font-medium" : "text-[16px]/[24px] font-semibold"}>{label}</span>
            {!isSlim && <span className="text-[13px]/[20px] text-secondary">JPEG, PNG or WEBP, up to 5 MB</span>}
          </>
        )}
      </label>
      {error && <Note isBad>{error}</Note>}
    </div>
  );
}

function IdForm({ app }) {
  const [number, setNumber] = useState("");
  const [name, setName] = useState("");
  const [front, setFront] = useState(null);
  const [back, setBack] = useState(null);
  const { run, isBusy, error, setError } = useAction();
  const missing =
    (!front && "Add the front of your ID") ||
    (number.length !== 14 && "The National ID number is 14 digits.") ||
    (!name.trim() && "Enter the name on your ID") ||
    "";

  async function send() {
    const form = new FormData();
    form.set("national_id_number", number);
    form.set("full_legal_name", name.trim());
    form.set("front_image", front.file);
    if (back) form.set("back_image", back.file);
    await api.submitKyc(form);
    app.notify("Your National ID was sent for review.");
    kycQuery.reload();
    app.refresh();
  }

  function submit(event) {
    event.preventDefault();
    if (missing) setError(missing);
    else run(send);
  }

  return (
    <form className={COLUMNS} onSubmit={submit} noValidate>
      <div className="grid grid-rows-[auto_1fr] gap-3">
        <PhotoPicker id="id-front" label="Scan or upload front of ID" photo={front} onPick={(photo) => { setFront(photo); setError(""); }} />
        <PhotoPicker id="id-back" label="Back of National ID (optional)" photo={back} onPick={setBack} isSlim />
      </div>
      <Panel className={`${SIDE_PANEL} max-[941px]:border-0 max-[941px]:bg-transparent max-[941px]:p-0`}>
        <Field id="id-number" label="National ID number" placeholder="14 digits" inputMode="numeric" value={number}
          inputClass="font-mono" onChange={(text) => { setNumber(digitsOnly(toLatinDigits(text)).slice(0, 14)); setError(""); }} />
        <Field id="id-name" label="Full legal name" placeholder="As shown on your ID" maxLength={100} value={name}
          onChange={(text) => { setName(text); setError(""); }} />
        {error && <Note isBad>{error}</Note>}
        <Button type="submit" isReady={!missing} disabled={isBusy}>{isBusy ? "Sending…" : "Submit National ID"}</Button>
        <p className="mt-auto border-t border-line pt-4 text-[13px]/[20px] text-muted">{REVIEW_NOTE}</p>
      </Panel>
    </form>
  );
}

// ---------- after sending ----------

const DOTS = { done: "bg-ink", now: "bg-accent ring-4 ring-accent/20", next: "border-[1.5px] border-edge" };

// Sent, in review, approved: one line joins them. Champagne marks the step that is happening now.
function Steps({ submission, approvedNote }) {
  const steps = [
    ["Sent", "done", submission?.created_at && whenText(new Date(submission.created_at))],
    ["In review", "now", "Usually within 24 hours"],
    ["Approved", "next", approvedNote],
  ];
  return (
    <ol className="flex min-h-56 flex-1 flex-col text-[14px]/[20px]">
      {steps.map(([name, state, note], index) => (
        <li key={name} aria-current={state === "now" ? "step" : undefined}
          className="relative flex flex-1 items-start justify-between gap-4 pb-7 pl-7 last:flex-none last:pb-0">
          <span aria-hidden="true" className={`absolute top-[5px] left-1 size-2.5 rounded-full ${DOTS[state]}`} />
          {index < steps.length - 1 && <span aria-hidden="true" className="absolute top-5 bottom-0 left-[8.5px] w-px bg-edge" />}
          <span className={state === "now" ? "font-semibold" : state === "next" ? "text-secondary" : "font-medium"}>{name}</span>
          {note && <span className="text-right text-secondary">{note}</span>}
        </li>
      ))}
    </ol>
  );
}

const photoPath = (submission, side) => `kyc/submissions/${submission.id}/file/${side}/`;

function Photo({ submission, side }) {
  const path = photoPath(submission, side);
  return <PrivatePhoto key={path} fetchPhoto={api.getPhoto} path={path} alt={`${side === "front" ? "Front" : "Back"} of your National ID`} className="rounded-panel! bg-raised" />;
}

// The back loads only when asked for.
function Photos({ submission }) {
  const [hasBackShown, setHasBackShown] = useState(false);

  return (
    <div className="grid grid-rows-[auto_1fr] gap-3">
      <Photo submission={submission} side="front" />
      {submission.has_back && (hasBackShown ? <Photo submission={submission} side="back" /> : (
        <Panel className="flex min-h-15 items-center justify-between gap-4 px-5">
          <span className="font-medium">Back of National ID</span>
          <TextButton onClick={() => setHasBackShown(true)}>View back</TextButton>
        </Panel>
      ))}
    </div>
  );
}

function Pending({ app, kyc }) {
  const { submission } = kyc;

  return (
    <div className={COLUMNS}>
      {submission && <Photos submission={submission} />}
      <Panel className="flex flex-col gap-8 p-7">
        <Steps submission={submission} approvedNote={app.isLocked ? "All services open" : "All services stay open"} />
        <Button onClick={() => app.go("home")}>Back to Home</Button>
      </Panel>
    </div>
  );
}

function Approved({ app, kyc, banner }) {
  const { submission } = kyc;
  return (
    <div className="grid max-w-[560px] gap-5">
      {banner && <Banner app={app} kyc={kyc} banner={banner} />}
      {submission && (
        <Panel className="p-5">
          <Rows rows={[
            ["Name on your ID", submission.full_legal_name],
            ["National ID number", <span className="font-mono">••••••••••{submission.national_id_last4}</span>],
          ]} />
        </Panel>
      )}
      <Button look="quiet" onClick={() => app.go("home")}>Back to Home</Button>
    </div>
  );
}
