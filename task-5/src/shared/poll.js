// Runs a request again and again, only while a component uses it.
import { useSyncExternalStore } from "react";

export function createPoll(run, ms) {
  let users = 0;
  let timer;
  let isRunning = false;

  async function turn() {
    if (document.hidden || isRunning) return; // a slow server gets one request at a time
    isRunning = true;
    try {
      await run();
    } finally {
      isRunning = false;
    }
  }

  return {
    get: () => 0, // nothing to draw: the query holds the data
    subscribe() {
      users += 1;
      if (users === 1) {
        timer = setInterval(turn, ms);
        document.addEventListener("visibilitychange", turn);
      }
      return () => {
        users -= 1;
        if (users > 0) return;
        clearInterval(timer);
        document.removeEventListener("visibilitychange", turn);
      };
    },
  };
}

const never = () => () => {};

export const usePoll = (poll, isOn = true) =>
  useSyncExternalStore(isOn ? poll.subscribe : never, poll.get);
