import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { SystemMessage, HumanMessage, AIMessage } from "@langchain/core/messages";
import { buildSystemPrompt, sanitizeMessages } from "./_lib/retrieval.js";

// Keys live ONLY on the server. No VITE_ prefix, so they never reach the browser.
const API_KEYS = [
  process.env.GEMINI_API_KEY_1,
  process.env.GEMINI_API_KEY_2,
].filter(Boolean);

// The system prompt is built per question: a small core profile plus only
// the data chunks that match the question (see api/_lib/retrieval.js).
// History is capped server-side, so a client cannot inflate token use by
// sending a huge conversation.
const createModel = (apiKey) =>
  new ChatGoogleGenerativeAI({
    apiKey,
    model: "gemini-2.5-flash",
    temperature: 0.3,
    maxOutputTokens: 400,
    // Factual Q&A over supplied data does not need deep thinking tokens.
    thinkingConfig: { thinkingBudget: 0 },
  });

const isQuotaError = (error) =>
  error?.status === 429 ||
  error?.message?.includes("429") ||
  error?.message?.includes("Quota");

const contentToText = (content) => {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === "string" ? part : part?.text || ""))
      .join("");
  }
  return String(content ?? "");
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!API_KEYS.length) {
    console.error("Chat error: no Gemini API key configured");
    return res.status(500).json({ error: "Chat failed" });
  }

  const { history, question, previousUserTexts } = sanitizeMessages(
    req.body?.messages,
  );
  if (!question) {
    return res.status(400).json({ error: "No question provided" });
  }

  const { prompt, chunkIds } = buildSystemPrompt(question, previousUserTexts);
  const langchainMessages = [
    new SystemMessage(prompt),
    ...history.map((msg) =>
      msg.role === "user" ? new HumanMessage(msg.text) : new AIMessage(msg.text),
    ),
  ];

  let lastError = null;
  for (const apiKey of API_KEYS) {
    try {
      const response = await createModel(apiKey).invoke(langchainMessages);
      // Size/usage logging only, never the user's text.
      console.log(
        "chat ok",
        JSON.stringify({
          chunks: chunkIds,
          promptChars: prompt.length,
          historyMessages: history.length,
          inputTokens: response.usage_metadata?.input_tokens ?? null,
          outputTokens: response.usage_metadata?.output_tokens ?? null,
        }),
      );
      return res.status(200).json({ reply: contentToText(response.content) });
    } catch (error) {
      lastError = error;
      if (!isQuotaError(error)) break;
      // Quota hit on this key: fall through and try the next one.
    }
  }

  console.error("Chat error:", lastError?.message || lastError);
  return res.status(500).json({ error: "Chat failed" });
}
