import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { SystemMessage, HumanMessage, AIMessage } from "@langchain/core/messages";
import {
  buildSystemPrompt,
  sanitizeMessages,
  CLARIFY_REPLY,
} from "./_lib/retrieval.js";

// Keys live ONLY on the server. No VITE_ prefix, so they never reach the browser.
const API_KEYS = [
  process.env.GEMINI_API_KEY_1,
  process.env.GEMINI_API_KEY_2,
].filter(Boolean);

// The system prompt is built per question: a small core profile plus only
// the data chunks that match the question (see api/_lib/retrieval.js).
// History is capped server-side, so a client cannot inflate token use by
// sending a huge conversation.
//
// Failure handling, so the user never sees an empty or misleading bubble:
// - unclear pronoun reference  -> clarifying question, no LLM call
// - question too long          -> 413, client explains the limit
// - empty model reply          -> one retry, then an honest fallback reply
// - all keys quota-exhausted   -> 429, client says the limit was reached
// - any other upstream failure -> 502, client asks to retry
const createModel = (apiKey) =>
  new ChatGoogleGenerativeAI({
    apiKey,
    model: "gemini-2.5-flash",
    temperature: 0.3,
    maxOutputTokens: 400,
    // Factual Q&A over supplied data does not need deep thinking tokens.
    thinkingConfig: { thinkingBudget: 0 },
  });

export const isQuotaError = (error) =>
  error?.status === 429 ||
  error?.message?.includes("429") ||
  error?.message?.includes("Quota");

export const contentToText = (content) => {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === "string" ? part : part?.text || ""))
      .join("");
  }
  return String(content ?? "");
};

const FALLBACK_REPLY =
  "Sorry, I could not generate an answer just now. Please ask again, and if it was a follow-up question, please name the project so I answer about the right one.";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "method_not_allowed" });
  }
  if (!API_KEYS.length) {
    console.error("Chat error: no Gemini API key configured");
    return res.status(502).json({ error: "upstream_failed" });
  }

  const { history, question, contextTexts, questionTooLong } =
    sanitizeMessages(req.body?.messages);
  if (!question) {
    return res.status(400).json({ error: "no_question" });
  }
  if (questionTooLong) {
    return res.status(413).json({ error: "question_too_long" });
  }

  const { prompt, chunkIds, needsClarification } = buildSystemPrompt(
    question,
    contextTexts,
  );

  // Pronoun follow-up with no matching data: ask, do not guess.
  if (needsClarification) {
    return res.status(200).json({ reply: CLARIFY_REPLY, clarification: true });
  }

  const langchainMessages = [
    new SystemMessage(prompt),
    ...history.map((msg) =>
      msg.role === "user" ? new HumanMessage(msg.text) : new AIMessage(msg.text),
    ),
  ];

  let lastError = null;
  let quotaErrors = 0;
  let emptyRetried = false;

  for (const apiKey of API_KEYS) {
    // One retry is allowed for an empty reply (model hiccup), on the same
    // key, so a transient empty response never reaches the user.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await createModel(apiKey).invoke(langchainMessages);
        const reply = contentToText(response.content).trim();
        const finishReason =
          response.response_metadata?.finishReason ||
          response.response_metadata?.finish_reason ||
          null;

        if (!reply) {
          console.error(
            "chat empty reply",
            JSON.stringify({ chunks: chunkIds, finishReason, attempt }),
          );
          if (!emptyRetried) {
            emptyRetried = true;
            continue;
          }
          return res.status(200).json({ reply: FALLBACK_REPLY });
        }

        // Size/usage logging only, never the user's text.
        console.log(
          "chat ok",
          JSON.stringify({
            chunks: chunkIds,
            promptChars: prompt.length,
            historyMessages: history.length,
            finishReason,
            inputTokens: response.usage_metadata?.input_tokens ?? null,
            outputTokens: response.usage_metadata?.output_tokens ?? null,
          }),
        );
        return res.status(200).json({ reply });
      } catch (error) {
        lastError = error;
        if (isQuotaError(error)) {
          quotaErrors++;
          break; // try the next key
        }
        console.error("Chat error:", error?.message || error);
        return res.status(502).json({ error: "upstream_failed" });
      }
    }
  }

  if (quotaErrors >= API_KEYS.length) {
    console.error("Chat error: all API keys quota-exhausted");
    return res.status(429).json({ error: "quota_exceeded" });
  }
  console.error("Chat error:", lastError?.message || lastError);
  return res.status(502).json({ error: "upstream_failed" });
}
