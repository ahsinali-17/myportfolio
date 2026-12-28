// Deterministic retrieval for the portfolio chatbot.
//
// The portfolio data is small (~25 logical chunks), so instead of sending
// all of Data.js to the model on every turn we build compact text chunks
// once and send only: a small always-on core profile + the chunks that
// match the question. No embeddings, no vector DB, no extra API call.
//
// Private fields (phone, date of birth, postal code) and display-only
// fields (image/icon URLs) are never put into a chunk.

import {
  Bio,
  skills,
  education,
  experience,
  projects,
  certifications,
} from "../../src/data/Data.js";

const MAX_CHUNKS = 4;
const MAX_CHUNK_CHARS = 3200; // retrieved chunks only, core excluded
const MAX_HISTORY_MESSAGES = 6;
const MAX_HISTORY_CHARS = 3000;
const MAX_MESSAGE_CHARS = 600;
const MAX_QUESTION_CHARS = 1000;

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "with",
  "is", "are", "was", "were", "what", "which", "who", "where", "when",
  "how", "does", "did", "do", "he", "his", "him", "about", "tell", "me",
  "please", "can", "you", "i", "want", "know", "give", "show", "list",
  "any", "some", "more", "it", "its", "that", "this", "there", "have",
  "has", "had", "use", "used", "using", "make", "made", "build", "built", "get",
]);

const normalize = (text) =>
  String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9+#. ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const squash = (text) => normalize(text).replace(/[^a-z0-9]/g, "");

const tokensOf = (text) =>
  normalize(text)
    .split(" ")
    .filter((t) => t.length > 2 && !STOPWORDS.has(t));

const slug = (text) =>
  normalize(text).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// ---------------------------------------------------------------- chunks

function coreProfile() {
  const allSkillNames = skills.flatMap((cat) => cat.skills.map((s) => s.name));
  const preferred = [
    "React Js", "Next Js", "React Native", "Node Js", "Express Js",
    "MongoDB", "Postgresql", "Tailwind CSS", "TypeScript",
  ];
  const coreStack = preferred.filter((name) =>
    allSkillNames.some((s) => normalize(s) === normalize(name)),
  );

  return [
    `Name: ${Bio.name}`,
    `Roles: ${Bio.roles.join(", ")}`,
    `Location: ${Bio.location.city}, ${Bio.location.province}, ${Bio.location.country}`,
    `Core stack: ${coreStack.join(", ")}`,
    `Email: ${Bio.email}`,
    `GitHub: ${Bio.github}`,
    `LinkedIn: ${Bio.linkedin}`,
    `Resume: ${Bio.resume}`,
    `Project titles: ${projects.map((p) => p.title).join("; ")}`,
  ].join("\n");
}

function buildChunks() {
  const chunks = [];

  chunks.push({
    id: "bio",
    text: [
      `About ${Bio.name}: ${Bio.description}`,
      `Roles: ${Bio.roles.join(", ")}`,
      `Location: ${Bio.location.city}, ${Bio.location.province}, ${Bio.location.country}`,
      `Email: ${Bio.email} | GitHub: ${Bio.github} | LinkedIn: ${Bio.linkedin}`,
      `Resume: ${Bio.resume}`,
      `Twitter/X: ${Bio.twitter} | Instagram: ${Bio.insta} | Facebook: ${Bio.facebook}`,
    ].join("\n"),
    keywords: [
      { text: Bio.name, weight: 15 },
      { text: "about", weight: 6 },
      { text: "contact", weight: 10 },
      { text: "email", weight: 10 },
      { text: "resume cv", weight: 10, list: true },
      { text: "hire", weight: 8 },
      { text: "location live based from", weight: 8, list: true },
      { text: Bio.location.city, weight: 10 },
      ...Bio.roles.map((r) => ({ text: r, weight: 6 })),
    ],
  });

  for (const cat of skills) {
    chunks.push({
      id: `skills-${slug(cat.title)}`,
      text:
        `${cat.title} skills: ` +
        cat.skills
          .map((s) => `${s.name} (level ${s.skillLevel}/100, ${s.skillExperience})`)
          .join(", "),
      keywords: [
        { text: cat.title, weight: 10 },
        ...cat.skills.map((s) => ({ text: s.name, weight: 14 })),
      ],
    });
  }

  chunks.push({
    id: "skills-index",
    text:
      "All skills by category:\n" +
      skills
        .map((cat) => `${cat.title}: ${cat.skills.map((s) => s.name).join(", ")}`)
        .join("\n"),
    keywords: [{ text: "skills tech stack technologies expertise", weight: 10, list: true }],
  });

  for (const job of experience) {
    chunks.push({
      id: `experience-${slug(job.company)}`,
      text: [
        `Experience: ${job.role} at ${job.company} (${job.date})`,
        job.desc,
        `Skills used: ${job.skills.join(", ")}`,
      ].join("\n"),
      keywords: [
        { text: job.company, weight: 16 },
        { text: job.role, weight: 8 },
        { text: "experience job work internship career worked", weight: 8, list: true },
        ...job.skills.map((s) => ({ text: s, weight: 5 })),
      ],
    });
  }

  for (const edu of education) {
    chunks.push({
      id: "education",
      text: [
        `Education: ${edu.degree}, ${edu.school} (${edu.date}, ${edu.status}, ${edu.grade})`,
        edu.desc,
      ].join("\n"),
      keywords: [
        { text: edu.school, weight: 14 },
        { text: edu.degree, weight: 10 },
        { text: "education degree university study cgpa graduated graduate graduation college subjects coursework", weight: 10, list: true },
        { text: "uet taxila", weight: 12, list: true },
      ],
    });
  }

  chunks.push({
    id: "certifications",
    text:
      "Certifications:\n" +
      certifications
        .map((c) => `- ${c.title}, ${c.school} (${c.date}): ${c.desc}`)
        .join("\n"),
    keywords: [
      { text: "certification certificate course certified certifications certificates", weight: 12, list: true },
      ...certifications.map((c) => ({ text: c.title, weight: 12 })),
      ...certifications.map((c) => ({ text: c.school, weight: 8 })),
    ],
  });

  for (const project of projects) {
    chunks.push({
      id: `project-${slug(project.title)}`,
      text: [
        `Project: ${project.title} | Category: ${project.category} | Duration: ${project.duration || "not stated"}`,
        `Description: ${project.description}`,
        `Tech/tags: ${(project.tags || []).join(", ")}`,
        project.features?.length
          ? `Features: ${project.features.join("; ")}`
          : null,
        project.challenges ? `Challenges: ${project.challenges}` : null,
        project.link ? `Link: ${project.link}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
      keywords: [
        { text: project.title, weight: 24 },
        { text: squash(project.title), weight: 24 },
        ...(project.tags || []).map((t) => ({ text: t, weight: 6 })),
        { text: project.category, weight: 5 },
        ...tokensOf(`${project.description} ${(project.features || []).join(" ")}`)
          .slice(0, 40)
          .map((t) => ({ text: t, weight: 1 })),
      ],
    });
  }

  chunks.push({
    id: "projects-index",
    text:
      "All projects (title | category | tech):\n" +
      projects
        .map((p) => `- ${p.title} | ${p.category} | ${(p.tags || []).join(", ")}`)
        .join("\n"),
    keywords: [{ text: "projects portfolio work built apps", weight: 8, list: true }],
  });

  return chunks;
}

const CHUNKS = buildChunks();
const CORE = coreProfile();
const byId = (id) => CHUNKS.find((c) => c.id === id);

// -------------------------------------------------------------- retrieval

const GENERIC_WORDS = new Set([
  "project", "skills", "developer", "application", "certificate",
  "certification", "experience", "education", "university", "stack",
  "frontend", "backend", "mobile", "website", "system", "platform",
]);

function scoreChunk(chunk, query, queryTokens, querySquashed) {
  let score = 0;
  for (const { text, weight, list } of chunk.keywords) {
    const phrase = normalize(text);
    if (!phrase) continue;
    // Mention frequency: the main topic of a chain is named again and
    // again, a name dropped in a suggested follow-up appears once.
    const mentions = Math.max(
      query.split(phrase).length - 1,
      squash(phrase).length > 3
        ? querySquashed.split(squash(phrase)).length - 1
        : 0,
    );
    const freq = mentions > 1 ? 1 + 0.5 * Math.min(mentions - 1, 2) : 1;
    if (list) {
      // Word-list keyword: any one word matching counts in full.
      if (phrase.split(" ").some((w) => queryTokens.has(w))) score += weight;
      continue;
    }
    if (phrase.includes(" ")) {
      const words = phrase
        .split(" ")
        .filter((w) => w.length > 2 && !STOPWORDS.has(w));
      const hits = words.filter((w) => queryTokens.has(w));
      if (words.length && hits.length === words.length) {
        score += weight * freq;
      } else if (
        hits.some((w) => w.length >= 6 && !GENERIC_WORDS.has(w))
      ) {
        // One distinctive word of a title is enough ("LangGraph" alone
        // means the LangGraph certificate), but a generic word is not
        // ("get" alone must not match "Get Roofed").
        score += weight * 0.75 * freq;
      } else if (words.length >= 4 && hits.length >= Math.ceil(words.length / 2)) {
        score += weight * (hits.length / words.length) * freq;
      } else if (
        squash(phrase).length > 4 &&
        querySquashed.includes(squash(phrase))
      ) {
        score += weight * freq;
      }
    } else if (queryTokens.has(phrase) || query.includes(phrase)) {
      score += weight * freq;
    }
  }
  return score;
}

function filteredProjectsIndex(filterFn, label) {
  const matched = projects.filter(filterFn);
  if (!matched.length) return null;
  return {
    id: `projects-index-${slug(label)}`,
    text:
      `${label} projects (title | category | tech):\n` +
      matched
        .map((p) => `- ${p.title} | ${p.category} | ${(p.tags || []).join(", ")}`)
        .join("\n"),
  };
}

const CATEGORY_FILTERS = [
  { label: "AI", words: ["ai", "artificial intelligence", "machine learning", "ml"],
    test: (p) => p.isAi || /ai/i.test(p.category || "") },
  { label: "Mobile app", words: ["mobile", "android", "ios", "phone app"],
    test: (p) => /mobile/i.test(p.category || "") },
  { label: "Web app", words: ["web", "website", "web app"],
    test: (p) => /web/i.test(p.category || "") },
  { label: "Game", words: ["game", "games"],
    test: (p) => /game/i.test(p.category || "") },
  { label: "Animation", words: ["animation", "animated", "gsap"],
    test: (p) => /animation/i.test(p.category || "") },
];

function intentChunks(query) {
  const q = ` ${query} `;
  const has = (...words) => words.some((w) => q.includes(` ${w}`) || query.includes(w));

  // "Which projects use React?" / "AI projects list" -> filtered index.
  if (has("project", "projects", "app", "apps", "built", "portfolio")) {
    for (const filter of CATEGORY_FILTERS) {
      if (filter.words.some((w) => query.includes(w))) {
        const chunk = filteredProjectsIndex(filter.test, filter.label);
        if (chunk) return [chunk];
      }
    }
    const allTags = [...new Set(projects.flatMap((p) => p.tags || []))];
    const tag = allTags.find(
      (t) => normalize(t).length > 2 && query.includes(normalize(t)),
    );
    if (tag) {
      const chunk = filteredProjectsIndex(
        (p) => (p.tags || []).some((t) => normalize(t) === normalize(tag)),
        tag,
      );
      if (chunk) return [chunk];
    }
    if (has("all", "list", "show", "which", "what")) {
      return [byId("projects-index")];
    }
  }

  // "Experience with React" is a skills question, not a jobs question.
  const namedSkillEarly = skills
    .flatMap((cat) => cat.skills.map((s) => ({ cat, name: s.name })))
    .find(({ name }) => query.includes(normalize(name)));
  if (
    namedSkillEarly &&
    has("experience", "years", "level", "good", "proficient", "expert", "know")
  ) {
    return [byId(`skills-${slug(namedSkillEarly.cat.title)}`)];
  }

  if (has("certification", "certifications", "certificate", "certificates", "course", "courses")) {
    return [byId("certifications")];
  }
  if (has("education", "degree", "university", "study", "studied", "cgpa", "graduated", "graduate", "graduation", "college", "uet", "subjects", "coursework")) {
    return [byId("education")];
  }
  if (has("experience", "internship", "intern", "job", "career", "worked", "company")) {
    return CHUNKS.filter((c) => c.id.startsWith("experience-"));
  }

  // Specific skill named -> its category chunk. General skills -> index.
  const namedSkill = skills
    .flatMap((cat) => cat.skills.map((s) => ({ cat, name: s.name })))
    .find(({ name }) => query.includes(normalize(name)));
  if (has("skill", "skills", "tech stack", "technologies", "expertise", "languages", "frameworks", "tools", "know", "good at", "experience with")) {
    if (namedSkill) return [byId(`skills-${slug(namedSkill.cat.title)}`)];
    const namedCategory = skills.find((cat) =>
      query.includes(normalize(cat.title).replace("other ", "")),
    );
    if (namedCategory) return [byId(`skills-${slug(namedCategory.title)}`)];
    return [byId("skills-index")];
  }
  if (namedSkill && has("level", "years", "proficient", "expert")) {
    return [byId(`skills-${slug(namedSkill.cat.title)}`)];
  }

  if (has("contact", "email", "resume", "cv", "hire", "reach", "linkedin", "github",
          "location", "live", "lives", "based", "from", "who is", "about him", "introduce")) {
    return [byId("bio")];
  }

  return null;
}

export const isFollowUpQuestion = (question) => {
  const q = normalize(question);
  return (
    q.split(" ").length <= 8 &&
    /\b(it|that|this|more|features|tech|challenges|duration|link|details|one|ones|there|years|long|level|another|other|first|second|last|same|them|those)\b/.test(q)
  );
};

export function retrieveChunks(question, contextTexts = []) {
  const q = normalize(question);
  const previous = Array.isArray(contextTexts)
    ? contextTexts
    : [contextTexts];

  // Follow-ups like "what tech did it use?" need earlier messages to know
  // which project "it" is. Use the recent conversation (user questions and
  // model answers), not just the immediate previous question: in a chain
  // ("Tell me about GetRoofed" -> "What tech in that?" -> "Common features
  // of that?") the project name is two questions back, and the immediate
  // previous question has no name in it. Model answers count too, because
  // they usually name the project even when the user never did.
  const effectiveQuery =
    isFollowUpQuestion(question) && previous.length
      ? `${previous.map(normalize).join(" ")} ${q}`
      : q;

  // Intent (list/filter/skills/...) is read from the current question only.
  // Reading it from the expanded context misfires: a model answer that
  // mentions "mobile app" would turn a features follow-up into a
  // mobile-projects list.
  const followUp = isFollowUpQuestion(question);
  if (!followUp) {
    const intent = intentChunks(q);
    if (intent) return intent.filter(Boolean);
  }

  const queryTokens = new Set(tokensOf(effectiveQuery));
  const querySquashed = squash(effectiveQuery);

  const scored = CHUNKS
    .filter((c) => c.id !== "projects-index" && c.id !== "skills-index")
    .map((chunk) => ({
      chunk,
      score: scoreChunk(chunk, effectiveQuery, queryTokens, querySquashed),
    }))
    .filter(({ score }) => score >= 8)
    .sort((a, b) => b.score - a.score)
    .filter(
      ({ score }, i, arr) =>
        !followUp || i === 0 || score >= arr[0].score * 0.65,
    );

  const selected = [];
  let chars = 0;
  for (const { chunk } of scored) {
    if (selected.length >= MAX_CHUNKS) break;
    if (selected.length && chars + chunk.text.length > MAX_CHUNK_CHARS) continue;
    selected.push(chunk);
    chars += chunk.text.length;
  }
  if (selected.length) return selected;

  // Follow-up that scoring could not resolve: fall back to intent on the
  // current question (e.g. "And his GitHub?") before giving up.
  if (followUp) {
    const intent = intentChunks(q);
    if (intent) return intent.filter(Boolean);
  }
  return selected;
}

// ------------------------------------------------------------ prompt build

export function buildSystemPrompt(question, contextTexts = []) {
  const chunks = retrieveChunks(question, contextTexts);
  const followUp = isFollowUpQuestion(question);
  const today = new Date().toISOString().slice(0, 10);

  const prompt = [
    `You are the portfolio assistant for ${Bio.name}. Answer only questions about his professional background, skills, education, projects and experience, using only the data below.`,
    `Rules: be concise and selective, answer the specific thing asked, do not dump whole sections. You may suggest a related question. Today: ${today}.`,
    // Strict no-guessing rule (Ahsin, 2026-12-28): an unclear question must
    // become one specifying question back to the user, never a guessed,
    // wrong-topic, or empty answer. This is the safety net for every
    // phrasing retrieval does not recognise, so new scenarios do not each
    // need a hard-coded rule.
    `STRICT RULE - never guess: Before answering, check that you know exactly (a) what the user is asking and (b) which specific project, skill, job, certificate or topic they mean. A reference like it/that/this/one/there normally means the main topic of the recent conversation; other names merely mentioned in a list, example or suggested follow-up question do not make it ambiguous, so answer about the main topic without asking. Ask only when there is genuinely no clear main topic, or two topics are equally likely, or the data below does not match what the question seems to be about. In that case do NOT answer, do NOT say "I'm not sure", and do NOT reply with anything empty or generic. Instead ask exactly one short specifying question, naming the possible options from the conversation when you can, for example: "Which one do you mean, Get Roofed or DocMind AI?" Only when the question is clear but the answer is simply not in the data, say "I'm not sure about that." If asked about unrelated topics, politely decline and redirect to his work.`,
    "",
    "CORE PROFILE:",
    CORE,
    ...(chunks.length
      ? ["", "RELEVANT DATA:", ...chunks.map((c) => c.text)]
      : []),
  ].join("\n");

  return {
    prompt,
    chunkIds: chunks.map((c) => c.id),
    followUp,
    // A pronoun follow-up that matched no data: the reference is unclear,
    // so the handler asks the user which project they mean instead of
    // letting the model guess or answer "not sure" about the wrong thing.
    needsClarification: followUp && chunks.length === 0,
  };
}

// Sent (without an LLM call) when a follow-up reference cannot be resolved.
export const CLARIFY_REPLY =
  "I want to make sure I answer about the right thing. Which project do you mean? Please tell me its name, for example Get Roofed or DocMind AI, and I will answer about that one.";

// ---------------------------------------------------------- message intake

const GREETING_PREFIX = "Hi! I'm here to help you learn about";

export function sanitizeMessages(messages) {
  if (!Array.isArray(messages)) {
    return {
      history: [],
      question: "",
      previousUserTexts: [],
      contextTexts: [],
      questionTooLong: false,
    };
  }

  const cleaned = messages
    .map((msg) => {
      const role =
        msg?.sender === "user" || msg?.role === "user" ? "user" : "model";
      const text = String(msg?.text ?? msg?.content ?? "").trim();
      return { role, text };
    })
    .filter((m) => m.text && !m.text.startsWith(GREETING_PREFIX));

  const userMessages = cleaned.filter((m) => m.role === "user");
  const rawQuestion = userMessages.at(-1)?.text || "";
  const question = rawQuestion.slice(0, MAX_QUESTION_CHARS);
  const questionTooLong = rawQuestion.length > MAX_QUESTION_CHARS;
  // Last few user questions before the current one, for follow-up chains.
  const previousUserTexts = userMessages.slice(-4, -1).map((m) => m.text);
  // Recent conversation before the current question (both sides), used to
  // resolve pronoun references during retrieval.
  const contextTexts = cleaned.slice(-7, -1).map((m) => m.text);

  // Keep only the recent tail, newest first while filling the budget.
  const tail = cleaned.slice(-MAX_HISTORY_MESSAGES);
  const kept = [];
  let chars = 0;
  for (let i = tail.length - 1; i >= 0; i--) {
    const isQuestion = i === tail.length - 1 && tail[i].role === "user";
    const text = tail[i].text.slice(
      0,
      isQuestion ? MAX_QUESTION_CHARS : MAX_MESSAGE_CHARS,
    );
    if (kept.length && chars + text.length > MAX_HISTORY_CHARS) break;
    kept.unshift({ role: tail[i].role, text });
    chars += text.length;
  }

  return { history: kept, question, previousUserTexts, contextTexts, questionTooLong };
}

export const __test = { CHUNKS, CORE, buildChunks };
