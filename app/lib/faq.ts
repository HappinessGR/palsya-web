/**
 * The public FAQ (/faq). Text lives in locales/<locale>/faq.json under
 * sections.<section>.items.<id>: q (question), a1 … (paragraphs) and an
 * optional list { l1 … }. This file only says which questions exist, in
 * which order, and in which order each answer's paragraphs and list appear.
 *
 * To add a question: add it here and to faq.json in every locale.
 */
export type FaqBlock = `a${number}` | "list";
export type FaqItem = { id: string; blocks: FaqBlock[]; list?: number };
export type FaqSection = { id: string; icon: string; items: FaqItem[] };

const p = (n: number): FaqBlock[] => Array.from({ length: n }, (_, i) => `a${i + 1}` as FaqBlock);

export const faq: FaqSection[] = [
  {
    id: "condition",
    icon: "heart",
    items: [
      { id: "whatIsPfp", blocks: ["a1", "a2", "list"], list: 6 },
      { id: "recoveryTime", blocks: p(1) },
      { id: "fullRecovery", blocks: p(1) },
      { id: "synkinesis", blocks: ["a1", "a2", "list"], list: 5 },
      { id: "noPhysio", blocks: p(2) },
    ],
  },
  {
    id: "palsya",
    icon: "sparkle",
    items: [
      { id: "whoFor", blocks: p(1) },
      { id: "notFor", blocks: ["a1", "list", "a2"], list: 3 },
      { id: "replaceDoctor", blocks: p(1) },
      { id: "whoCreated", blocks: p(1) },
      { id: "devices", blocks: p(1) },
      { id: "languages", blocks: p(2) },
      { id: "vsVideos", blocks: p(2) },
    ],
  },
  {
    id: "start",
    icon: "play",
    items: [
      { id: "whenStart", blocks: p(2) },
      { id: "over90", blocks: p(2) },
      { id: "whatNeed", blocks: ["list", "a1"], list: 3 },
      { id: "assessment", blocks: p(1) },
      { id: "referral", blocks: p(1) },
    ],
  },
  {
    id: "programme",
    icon: "calendar",
    items: [
      { id: "dailyTime", blocks: p(1) },
      { id: "missDay", blocks: p(1) },
      { id: "doMore", blocks: p(2) },
      { id: "redo", blocks: p(1) },
      { id: "tooEasy", blocks: p(1) },
    ],
  },
  {
    id: "scanner",
    icon: "camera",
    items: [
      { id: "how", blocks: p(2) },
      { id: "accurate", blocks: p(2) },
      { id: "photosStored", blocks: p(2) },
      { id: "share", blocks: p(1) },
      { id: "required", blocks: p(1) },
    ],
  },
  {
    id: "consultations",
    icon: "video",
    items: [
      { id: "what", blocks: p(2) },
      { id: "howQuick", blocks: p(1) },
      { id: "chooseClinician", blocks: p(1) },
      { id: "more", blocks: p(1) },
      { id: "ownDoctor", blocks: p(1) },
    ],
  },
  {
    id: "pricing",
    icon: "credit",
    items: [
      { id: "trial", blocks: p(1) },
      { id: "afterPlan", blocks: p(2) },
      { id: "upgrade", blocks: p(1) },
      { id: "refund", blocks: p(2) },
      { id: "secure", blocks: p(1) },
      { id: "insurance", blocks: p(2) },
    ],
  },
  {
    id: "privacy",
    icon: "shield",
    items: [
      { id: "collect", blocks: p(2) },
      { id: "gdpr", blocks: p(1) },
      { id: "delete", blocks: p(1) },
      { id: "cookies", blocks: p(1) },
    ],
  },
  {
    id: "clinicians",
    icon: "stethoscope",
    items: [
      { id: "recommend", blocks: p(1) },
      { id: "guidelines", blocks: p(1) },
      { id: "integrate", blocks: p(1) },
      { id: "diga", blocks: p(1) },
    ],
  },
  {
    id: "help",
    icon: "help-circle",
    items: [
      { id: "technical", blocks: p(1) },
      { id: "clinical", blocks: p(1) },
      { id: "worse", blocks: ["a1", "list", "a2"], list: 4 },
      { id: "suggestion", blocks: p(1) },
    ],
  },
];

/** Peer-reviewed review cited in "Is the facial scanner medically accurate?". */
export const FAQ_RESEARCH_URL =
  "https://journals.lww.com/plasreconsurg/fulltext/2025/09000/artificial_intelligence_in_facial_palsy_treatment_.25.aspx";

export const findFaqItem = (sectionId: string, itemId: string) =>
  faq.find((s) => s.id === sectionId)?.items.find((i) => i.id === itemId);
