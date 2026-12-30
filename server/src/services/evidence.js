import { encode } from 'gpt-tokenizer/encoding/o200k_base';

export const evidenceLimit = 6000;
export function reference(row, number) {
  return '[' + number + '] ' + JSON.stringify({ source: row.source, excerpt: row.chunk }) + '\n';
}

// Keep the stored reference panel identical to the text used by the model.
export function selectEvidence(rows, budget = evidenceLimit) {
  const selected = [];
  const seen = new Set();
  for (const row of rows) {
    const key = row.chunk.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!key || seen.has(key) || key.length > budget * 16) continue;
    const citation = selected.length + 1;
    const size = encode(reference(row, citation), { disallowedSpecial: new Set() }).length;
    if (size > budget) continue;
    selected.push({ ...row, citation });
    seen.add(key);
    budget -= size;
    if (selected.length === 10) break;
  }
  return selected;
}
