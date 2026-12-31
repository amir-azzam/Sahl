import { useRef, useState } from "react";

// Runs one button action at a time, so a double click can never pay twice.
// run(action) gives true when it worked. When it fails, the message is in error.
export function useAction() {
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState("");
  const isRunning = useRef(false); // changes at once, isBusy only on the next drawing

  async function run(action) {
    if (isRunning.current) return false;
    isRunning.current = true;
    setIsBusy(true);
    setError("");
    try {
      await action();
      return true;
    } catch (actionError) {
      setError(actionError.message);
      return false;
    } finally {
      isRunning.current = false;
      setIsBusy(false);
    }
  }

  return { run, isBusy, error, setError };
}
