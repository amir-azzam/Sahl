// An ID photo. The file needs the token, so a plain src cannot load it.
import { useCallback, useState } from "react";
import { Note } from "./controls.jsx";

// Use it with key={path}, so a new photo starts without the old error.
export function PrivatePhoto({ fetchPhoto, path, alt, className = "" }) {
  const [error, setError] = useState("");
  const show = useCallback((image) => {
    if (!image) return undefined;
    const request = new AbortController();
    let address = "";
    fetchPhoto(path, request.signal).then(
      (blob) => {
        if (request.signal.aborted) return;
        address = URL.createObjectURL(blob);
        image.src = address;
      },
      (problem) => !request.signal.aborted && setError(problem.message),
    );
    return () => {
      request.abort();
      URL.revokeObjectURL(address);
    };
  }, [fetchPhoto, path]);

  if (error) return <Note isBad>{error}</Note>;
  return <img ref={show} alt={alt} className={`aspect-[1.585] w-full rounded-control object-contain ${className}`} />;
}
