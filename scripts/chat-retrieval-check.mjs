// Retrieval eval for the portfolio chatbot. No API key needed.
// Run: node scripts/chat-retrieval-check.mjs
//
// Each case checks that the right chunk(s) are retrieved and that the
// system prompt stays small. The old prompt (full pretty-printed Data.js)
// was 25,572 chars on every turn.

import {
  buildSystemPrompt,
  sanitizeMessages,
  CLARIFY_REPLY,
} from "../api/_lib/retrieval.js";

const cases = [
  // [question, previousUserText, expected chunk id substring]
  ["Tell me about Get Roofed", "", "project-get-roofed"],
  ["What is ScreenSenseAI?", "", "project-screensenseai-fyp"],
  ["What tech did it use?", "Tell me about Get Roofed", "project-get-roofed"],
  ["Tell me more about its features", "What is DocMind AI?", "project-docmind-ai"],
  // 3-question chain: the project name is two questions back.
  ["Common features of that?", ["Tell me about GetRoofed", "What tech is used in that?"], "project-get-roofed"],
  ["And its challenges?", ["Tell me about DocMind AI", "What tech in that?", "Common features of that?"], "project-docmind-ai"],
  ["Compare WealthBrain AI and Get Roofed", "", "project-wealthbrain-ai"],
  ["List all his projects", "", "projects-index"],
  ["Which AI projects has he built?", "", "projects-index-ai"],
  ["Show me his mobile apps", "", "projects-index-mobile-app"],
  ["Which projects use React Native?", "", "projects-index-react-native"],
  ["What are his skills?", "", "skills-index"],
  ["How good is he at React Js?", "", "skills-frontend"],
  ["What backend technologies does he know?", "", "skills-backend"],
  ["Tell me about his work experience", "", "experience-blink-consolidate"],
  ["Where did he do his internship?", "", "experience-"],
  ["What is his education?", "", "education"],
  ["What is his CGPA?", "", "education"],
  ["Does he have any certifications?", "", "certifications"],
  ["How can I contact him?", "", "bio"],
  ["Where does he live?", "", "bio"],
  ["Who is Ahsin?", "", "bio"],
  ["What is the capital of France?", "", null], // core only, model declines
  ["What is his favourite food?", "", null], // core only, not in data
];

let failures = 0;
let totalChars = 0;

for (const [question, previous, expected] of cases) {
  const { prompt, chunkIds } = buildSystemPrompt(question, previous);
  totalChars += prompt.length;
  const ok =
    expected === null
      ? chunkIds.length === 0
      : chunkIds.some((id) => id.includes(expected));
  const small = prompt.length < 6000;
  if (!ok || !small) failures++;
  console.log(
    `${ok && small ? "PASS" : "FAIL"}  ${String(prompt.length).padStart(5)} chars  ` +
      `[${chunkIds.join(", ") || "core only"}]  ${question}`,
  );
}

// Private / display-only data must never reach the prompt.
const { prompt: fullPrompt } = buildSystemPrompt("Tell me everything about Ahsin");
for (const forbidden of ["+92", "17th August", "47040", "/projects/", "upload.wikimedia"]) {
  if (fullPrompt.includes(forbidden)) {
    failures++;
    console.log(`FAIL  prompt leaks forbidden content: ${forbidden}`);
  }
}

// History caps: greeting dropped, tail kept, sizes bounded.
const longHistory = [
  { sender: "model", text: "Hi! I'm here to help you learn about Ahsin Ali's professional background" },
  ...Array.from({ length: 30 }, (_, i) => ({
    sender: i % 2 ? "model" : "user",
    text: `message ${i} `.repeat(100),
  })),
  { sender: "user", text: "What are his skills?" },
];
const { history, question } = sanitizeMessages(longHistory);
const historyChars = history.reduce((sum, m) => sum + m.text.length, 0);
if (history.length > 6 || historyChars > 3600 || question !== "What are his skills?") {
  failures++;
  console.log(`FAIL  history caps: ${history.length} msgs, ${historyChars} chars`);
} else {
  console.log(`PASS  history caps: ${history.length} msgs, ${historyChars} chars`);
}

// Unclear pronoun reference -> clarification, never a guess.
const unclear = buildSystemPrompt("What tech did it use?", []);
if (!unclear.needsClarification || !CLARIFY_REPLY.includes("Which project")) {
  failures++;
  console.log("FAIL  unclear follow-up should need clarification");
} else {
  console.log("PASS  unclear follow-up asks for clarification");
}

// Entity named only in the model's previous answer still resolves.
const fromModelAnswer = buildSystemPrompt("Common features of that?", [
  "Tell me about your best app",
  "Get Roofed is a real estate mobile app.",
  "What tech did it use?",
  "The Get Roofed app used React Native and Supabase.",
]);
if (!fromModelAnswer.chunkIds.includes("project-get-roofed")) {
  failures++;
  console.log("FAIL  entity from model answer should resolve");
} else {
  console.log("PASS  entity from model answer resolves");
}

// Over-long question is flagged so the API can return 413.
const tooLong = sanitizeMessages([
  { sender: "user", text: "x".repeat(1500) },
]);
if (!tooLong.questionTooLong) {
  failures++;
  console.log("FAIL  over-long question not flagged");
} else {
  console.log("PASS  over-long question flagged");
}

// The strict no-guessing instruction must reach the model on every turn.
{
  const { prompt } = buildSystemPrompt("What tech in that?", []);
  const ok =
    prompt.includes("STRICT RULE - never guess") &&
    prompt.includes("ask exactly one short specifying question") &&
    prompt.includes("main topic of the recent conversation");
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  strict clarify instruction in prompt`);
}

// Regression (live, 2026-12-28): a suggested follow-up naming other
// projects must not pull their chunks into the next answer.
{
  const msgs = [
    { sender: "user", text: "Tell me about GetRoofed?" },
    { sender: "model", text: "Get Roofed is a real estate app." },
    { sender: "user", text: "What tech in that?" },
    {
      sender: "model",
      text: "The tech stack used in Get Roofed includes React Native and Supabase. Would you like to know about another project like Employeed or WealthBrain AI?",
    },
    { sender: "user", text: "Common features of that?" },
  ];
  const { contextTexts } = sanitizeMessages(msgs);
  const { chunkIds } = buildSystemPrompt("Common features of that?", contextTexts);
  const ok =
    chunkIds.includes("project-get-roofed") &&
    !chunkIds.includes("project-employeed") &&
    !chunkIds.includes("project-wealthbrain-ai");
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  suggested names do not hijack follow-up -> [${chunkIds.join(", ")}]`);
}

// Full conversation chains across every topic, not just projects.
// Each turn must retrieve the right chunk; model answers are realistic
// (they name the topic, as real answers do).
const chains = {
  skills: [
    ["What are Ahsin's skills?", "skills-index"],
    ["How good is he at React Js?", "skills-frontend"],
    ["And backend?", "skills-backend"],
    ["Does he know TypeScript?", "skills-languages"],
    ["How many years?", "skills-languages"],
    ["How much experience does he have with React Js?", "skills-frontend"],
  ],
  education: [
    ["Where did he study?", "education"],
    ["What was his CGPA?", "education"],
    ["Which subjects did he take in that?", "education"],
    ["When did he graduate?", "education"],
  ],
  certificates: [
    ["Does he have any certifications?", "certifications"],
    ["Which one is about AI?", "certifications"],
    ["Tell me about the LangGraph one", "certifications"],
    ["When did he get that?", "certifications"],
  ],
  experience: [
    ["Where has he worked?", "experience-"],
    ["What did he do there?", "experience-"],
    ["Tell me about Blink Consolidate", "experience-blink-consolidate"],
    ["How long was that?", "experience-blink-consolidate"],
    ["What skills did he use there?", "experience-blink-consolidate"],
  ],
  contact: [
    ["How can I contact him?", "bio"],
    ["What is his LinkedIn?", "bio"],
    ["And his GitHub?", "bio"],
    ["Where does he live?", "bio"],
  ],
  projectsTopicSwitch: [
    ["Tell me about DocMind AI", "project-docmind-ai"],
    ["What tech in that?", "project-docmind-ai"],
    ["Common features of that?", "project-docmind-ai"],
    ["What are his skills?", "skills-index"],
  ],
};

for (const [name, turns] of Object.entries(chains)) {
  const msgs = [];
  for (const [question, expected] of turns) {
    msgs.push({ sender: "user", text: question });
    const { contextTexts } = sanitizeMessages(msgs);
    const { chunkIds } = buildSystemPrompt(question, contextTexts);
    const ok = chunkIds.some((id) => id.includes(expected));
    if (!ok) failures++;
    console.log(
      `${ok ? "PASS" : "FAIL"}  [${name}] ${question} -> [${chunkIds.join(", ")}]`,
    );
    msgs.push({ sender: "model", text: `(answer about ${expected})` });
  }
}

console.log(
  `\nAverage prompt: ${Math.round(totalChars / cases.length)} chars ` +
    `(~${Math.round(totalChars / cases.length / 4)} tokens est.) vs old 25,572 chars (~6,400 tokens est.)`,
);
console.log(failures ? `\n${failures} failure(s)` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
