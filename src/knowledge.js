// Tiny retrieval layer: loads ./knowledge/*.md, splits by heading, ranks chunks by keyword overlap.
// No vector DB needed for a handful of docs. Swap retrieve() for embeddings + pgvector later.
import fs from "node:fs";
import path from "node:path";

const STOP = new Set(
  "a an the is are was were be to of and or in on at for with do does did can could i you we my your our it this that what when where how much many any have has there please hi hello".split(" ")
);

const tokenize = (s) =>
  s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((t) => t.length > 1 && !STOP.has(t));

let chunks = [];

export function loadKnowledge(dir = path.resolve("knowledge")) {
  chunks = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".md")).sort()) {
    const text = fs.readFileSync(path.join(dir, file), "utf8");
    const docTitle = (text.match(/^# (.+)$/m) || [, file])[1];
    for (const part of text.split(/\n(?=## )/)) {
      const heading = (part.match(/^##? (.+)$/m) || [, docTitle])[1];
      chunks.push({ id: `${file}#${heading}`, source: file, heading, text: part.trim(), tokens: new Set(tokenize(part)) });
    }
  }
  console.log(`Loaded ${chunks.length} knowledge chunks from ${dir}`);
  return chunks.length;
}

export function retrieve(question, k = 4) {
  const q = tokenize(question);
  const scored = chunks
    .map((c) => {
      let score = 0;
      for (const t of q) {
        if (c.tokens.has(t)) score += 1;
        else if ([...c.tokens].some((ct) => ct.startsWith(t.slice(0, 5)) && t.length > 4)) score += 0.5;
      }
      if (q.some((t) => c.heading.toLowerCase().includes(t))) score += 1;
      return { ...c, score };
    })
    .sort((a, b) => b.score - a.score);
  const top = scored.filter((c) => c.score > 0).slice(0, k);
  // Always give the model something: fall back to the first chunks (about/hours) if nothing matched.
  return top.length ? top : scored.slice(0, 2);
}
