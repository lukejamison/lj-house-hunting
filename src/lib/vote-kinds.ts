export const VOTE_CHOICES = [
  { id: "yes", label: "Yes" },
  { id: "maybe", label: "Maybe" },
  { id: "no", label: "No" },
] as const;

export type VoteChoice = (typeof VOTE_CHOICES)[number]["id"];

export type Vote = {
  name: string;
  choice: VoteChoice;
};

const NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} .'-]*$/u;

export function isVoteChoice(value: string): value is VoteChoice {
  return VOTE_CHOICES.some((choice) => choice.id === value);
}

export function choiceLabel(choice: VoteChoice): string {
  return VOTE_CHOICES.find((item) => item.id === choice)?.label ?? choice;
}

export function normalizeVoterName(value: string): { ok: true; name: string; key: string } | { ok: false; error: string } {
  const name = value.trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, error: "Add your name, then vote." };
  if (name.length > 40) return { ok: false, error: "Names need to be 40 characters or shorter." };
  if (!NAME_PATTERN.test(name)) return { ok: false, error: "Use a name with letters, not a sentence." };
  return { ok: true, name, key: name.toLocaleLowerCase("en-US") };
}

export function formatVoteLine(votes: Vote[]): string {
  const counts = { yes: 0, maybe: 0, no: 0 };
  for (const vote of votes) counts[vote.choice] += 1;
  return VOTE_CHOICES
    .filter((choice) => counts[choice.id] > 0)
    .map((choice) => `${counts[choice.id]} ${choice.id}`)
    .join(" · ");
}

export function sortVotes(votes: Vote[]): Vote[] {
  const rank: Record<VoteChoice, number> = { yes: 0, maybe: 1, no: 2 };
  return [...votes].sort(
    (a, b) => rank[a.choice] - rank[b.choice] || a.name.localeCompare(b.name, "en"),
  );
}
