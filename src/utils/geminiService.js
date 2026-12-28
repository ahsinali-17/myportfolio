// The Gemini key no longer lives here. This file only talks to our own server.
export const askAboutMe = async (messages) => {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // Only the recent tail is needed for context. The server caps this too,
    // but trimming here saves bandwidth on slow connections.
    body: JSON.stringify({ messages: messages.slice(-6) }),
  });

  if (!res.ok) {
    throw new Error("Chat request failed");
  }

  const data = await res.json();
  return data.reply;
};
