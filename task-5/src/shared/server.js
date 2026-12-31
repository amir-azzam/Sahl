// Where the Django API is, and how every page talks to it.
export const DEFAULT_SERVER =
  import.meta.env.VITE_API_URL || `${location.protocol}//${location.hostname || "127.0.0.1"}:8000`;

// Django sends { detail: "..." } or { field: ["..."] }. Turn both into one line of text.
export function errorText(data, status) {
  if (data.detail) return data.detail;
  return Object.values(data).flat().join(" ") || `Something went wrong (error ${status}).`;
}

// Gives the Response. A server that does not answer gives an error with noAnswer.
export async function send(server, path, { method = "GET", body, token, signal } = {}) {
  const isForm = body instanceof FormData;
  const headers = {};
  // The browser adds the multipart boundary to a form by itself.
  if (body && !isForm) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Token ${token}`;
  try {
    return await fetch(`${server.replace(/\/$/, "")}/api/${path}`, {
      method,
      headers,
      body: isForm ? body : body && JSON.stringify(body),
      signal: signal || AbortSignal.timeout(isForm ? 60000 : 10000),
    });
  } catch {
    const error = new Error("Can't reach the server. Is Django running?");
    error.noAnswer = true;
    throw error;
  }
}

export const UNREADABLE = "The server sent an unreadable reply. Check your History before you pay again.";

// The JSON of a good answer. A refusal becomes an error with the server's words and status.
export async function readAnswer(response) {
  if (response.status === 204) return null;
  let data = {};
  try {
    // An empty body is not JSON, so it fails here too.
    data = JSON.parse(await response.text());
  } catch {
    // A good status with no readable body is not a success: the money may or may not have moved.
    if (response.ok) {
      const error = new Error(UNREADABLE);
      error.noAnswer = true;
      throw error;
    }
  }
  if (!response.ok) {
    const error = new Error(errorText(data, response.status));
    error.status = response.status;
    throw error;
  }
  return data;
}
