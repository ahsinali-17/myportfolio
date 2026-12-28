// The Gemini key no longer lives here. This file only talks to our own server.
//
// Errors carry a `code` so the UI can tell the user what actually happened
// (limit reached vs too long vs timeout) instead of one generic message.
export const askAboutMe = async (messages) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  let res;
  try {
    res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Only the recent tail is needed for context. The server caps this too,
      // but trimming here saves bandwidth on slow connections.
      body: JSON.stringify({ messages: messages.slice(-6) }),
      signal: controller.signal,
    });
  } catch (error) {
    const wrapped = new Error(
      error?.name === "AbortError" ? "Chat request timed out" : "Network error",
    );
    wrapped.code = error?.name === "AbortError" ? "timeout" : "network";
    throw wrapped;
  } finally {
    clearTimeout(timeout);
  }

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const wrapped = new Error(data.error || "Chat request failed");
    wrapped.code = data.error || "upstream_failed";
    throw wrapped;
  }
  if (!data.reply || !String(data.reply).trim()) {
    const wrapped = new Error("Empty reply");
    wrapped.code = "empty_reply";
    throw wrapped;
  }
  return data.reply;
};
