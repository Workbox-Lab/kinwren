// How the child notices are split into cards. The words are never changed or dropped: each
// function only decides which card a paragraph goes in, and every paragraph lands in exactly one.

/** Location disclosure: what parents see, how sharing stops, what Kinwren does not do. */
export function disclosureGroups(body: readonly string[]): {
  see: string[];
  stop: string[];
  not: string[];
} {
  return { see: body.slice(0, 2), stop: body.slice(2, 3), not: body.slice(3) };
}

/** Pairing notice: everything but the last line in one card, the last line (trust the code giver) in its own. */
export function pairingGroups(lines: readonly string[]): { main: string[]; trust: string[] } {
  return { main: lines.slice(0, -1), trust: lines.slice(-1) };
}
