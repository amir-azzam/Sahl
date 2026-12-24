import { useEffect, useState } from "react";

// Runs load() now and again when something in deps changes. Gives { data } or { error }.
export function useLoad(load, deps) {
  const [result, setResult] = useState({});

  useEffect(() => {
    let isOld = false; // ignore a slow answer when a newer request already started
    setResult({});
    load().then(
      (data) => !isOld && setResult({ data }),
      (error) => !isOld && setResult({ error: error.message }),
    );
    return () => {
      isOld = true;
    };
  }, deps);

  return result;
}
