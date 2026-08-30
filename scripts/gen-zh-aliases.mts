import fs from "node:fs";

const text = fs.readFileSync("C:/Users/Parpy/Downloads/message.txt", "utf8");
const lines = text
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter(Boolean);

const parsed = new Map<string, string[]>();
for (const line of lines) {
  const m = line.match(
    /^(.+?)\s+([\u3400-\u9FFF\uF900-\uFAFF]+)\s+([\u3400-\u9FFF\uF900-\uFAFF]+)$/,
  );
  if (!m) {
    console.log("FAIL", line);
    continue;
  }
  parsed.set(m[1], [...new Set([m[2], m[3]])]);
}

const seedSrc = fs.readFileSync("src/lib/item-seeds.ts", "utf8");
const names = [...seedSrc.matchAll(/name:\s*"([^"]+)"/g)].map((m) => m[1]);

console.log("seeds", names.length, "zh", parsed.size);
console.log(
  "in seeds not in zh:",
  names.filter((n) => !parsed.has(n)),
);
console.log(
  "in zh not in seeds:",
  [...parsed.keys()].filter((n) => !names.includes(n)),
);

const entries = [...parsed.entries()].sort((a, b) =>
  a[0].localeCompare(b[0]),
);
const body = entries
  .map(([en, aliases]) => {
    const lit = aliases.map((a) => JSON.stringify(a)).join(", ");
    return `  ${JSON.stringify(en)}: [${lit}],`;
  })
  .join("\n");

const out = `/**
 * Simplified + Traditional Chinese search aliases for guild item listings.
 * Display names stay English / Discord shorthand — these only affect search.
 *
 * Source: guild Chinese roster (message.txt). SC then TC; duplicates collapsed.
 */
export const ITEM_ZH_ALIASES: Readonly<Record<string, readonly string[]>> = {
${body}
};
`;

fs.writeFileSync("src/lib/item-aliases-zh.ts", out, "utf8");
console.log("wrote src/lib/item-aliases-zh.ts", entries.length);
