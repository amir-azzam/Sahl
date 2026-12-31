import { useState } from "react";
import { readAllMessages, readMessage } from "../api.js";
import { lastPhoneStore, smsPoll, smsQuery, usedCodeStore } from "../queries.js";
import { endSession } from "../session.js";
import { useAlarm } from "../shared/clock.js";
import { Note, TextButton } from "../shared/controls.jsx";
import { clockText, whenText } from "../shared/dates.js";
import { phoneText } from "../shared/phone.js";
import { usePoll } from "../shared/poll.js";
import { useQuery } from "../shared/query.js";
import { useStore } from "../shared/store.js";
import { useAction } from "../shared/useAction.js";
import { CODE_MESSAGE, nextExpiry, readSms } from "./messages.js";

// The server does not say when a code was used. This ATM knows it for its own withdrawals:
// the used code is the newest one that was sent before that moment.
function usedTimes(messages, used, phone) {
  const times = new Map();
  for (const use of used) {
    if (use.phone !== phone) continue;
    const message = messages.find((item) => CODE_MESSAGE.test(item.text) && new Date(item.created_at) <= new Date(use.time));
    if (message) times.set(message.id, use.time);
  }
  return times;
}

export function Thread({ session, now }) {
  const { data, error } = useQuery(smsQuery);
  usePoll(smsPoll);
  const lastPhone = useStore(lastPhoneStore);
  const used = useStore(usedCodeStore);
  const { run, error: readError } = useAction();
  const messages = data?.messages || [];
  const times = usedTimes(messages, used, session.phone);
  useAlarm(nextExpiry(messages, now));

  async function markRead(call) {
    await call();
    await smsQuery.reload();
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-5 pt-2 pb-2">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-secondary">{phoneText(session.phone)}</span>
        <TextButton onClick={() => endSession()}>Switch account</TextButton>
      </div>
      {lastPhone && lastPhone !== session.phone && (
        <div className="grid justify-items-start">
          <p className="text-[13px]/[20px] text-on-warning">
            The last SMS went to <span className="font-mono">{phoneText(lastPhone)}</span>.
          </p>
          <TextButton onClick={() => endSession()}>Switch account</TextButton>
        </div>
      )}
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold">Sahl</span>
        <TextButton disabled={!messages.some((message) => !message.is_read)} onClick={() => run(() => markRead(readAllMessages))}>
          Mark all as read
        </TextButton>
      </div>
      {(error || readError) && <Note isBad>{error || readError}</Note>}
      {!data && !error && <p role="status" className="text-muted">Loading…</p>}
      {data && messages.length === 0 && <p className="text-muted">No messages yet.</p>}
      <ul className="grid min-h-0 content-start gap-3 overflow-y-auto">
        {messages.map((message) => (
          <Message key={message.id} message={message} now={now} usedAt={times.get(message.id)}
            onRead={() => run(() => markRead(() => readMessage(message.id)))} />
        ))}
      </ul>
    </div>
  );
}

function Message({ message, now, usedAt, onRead }) {
  const [copyText, setCopyText] = useState("Copy code");
  const { start, code, rest, isHidden, isUnread, canCopy } = readSms(message, now);

  async function copyCode() {
    // It may have expired since this was drawn.
    if (!readSms(message, Date.now()).canCopy) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopyText("Copied");
    } catch {
      setCopyText("Couldn’t copy");
    }
    if (isUnread) onRead();
  }

  const body = !code ? message.text : (
    <>
      <span className="block">{start}</span>
      <span className="block font-mono text-[28px]/[36px] tracking-widest">{code}</span>
      <span className="block">
        {!isHidden ? rest : usedAt ? `Code used at ${clockText(new Date(usedAt))}` : "This code no longer works."}
      </span>
    </>
  );

  return (
    <li className="grid gap-1">
      <p className="flex items-center gap-2 text-[12px]/[16px] text-muted">
        {isUnread && <span className="size-2 rounded-full bg-accent"><span className="sr-only">Unread</span></span>}
        {whenText(new Date(message.created_at))}
      </p>
      <button type="button" onClick={isUnread ? onRead : undefined}
        className="rounded-2xl rounded-tl-md border border-line bg-surface px-4 py-3 text-left text-[14px]/[20px]">
        {body}
      </button>
      {canCopy && <TextButton className="justify-self-start" onClick={copyCode}>{copyText}</TextButton>}
    </li>
  );
}
