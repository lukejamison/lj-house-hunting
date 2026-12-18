import { sql } from "@/lib/db";
import { isListingId } from "@/lib/listings";
import { isVoteChoice, sortVotes, type Vote, type VoteChoice } from "@/lib/vote-kinds";

type VoteRow = {
  listing_id: string;
  voter_name: string;
  choice: string;
};

function toVote(row: VoteRow): Vote {
  if (!isVoteChoice(row.choice)) throw new Error("A vote has an unknown choice.");
  return { name: row.voter_name, choice: row.choice };
}

export async function listVotes(): Promise<Record<string, Vote[]>> {
  const rows = await sql<VoteRow>(
    "select listing_id, voter_name, choice from listing_votes order by voter_name asc",
  );
  const grouped: Record<string, Vote[]> = {};
  for (const row of rows) {
    const vote = toVote(row);
    const bucket = grouped[row.listing_id] ?? [];
    bucket.push(vote);
    grouped[row.listing_id] = bucket;
  }
  for (const id of Object.keys(grouped)) grouped[id] = sortVotes(grouped[id]);
  return grouped;
}

export async function votesFor(listingId: string): Promise<Vote[]> {
  if (!isListingId(listingId)) return [];
  const rows = await sql<VoteRow>(
    "select listing_id, voter_name, choice from listing_votes where listing_id = ? order by voter_name asc",
    [listingId],
  );
  return sortVotes(rows.map(toVote));
}

async function houseExists(listingId: string): Promise<boolean> {
  const rows = await sql<{ id: string }>("select id from listings where id = ?", [listingId]);
  return rows.length > 0;
}

export async function castVote(
  listingId: string,
  voterKey: string,
  voterName: string,
  choice: VoteChoice,
): Promise<Vote[] | null> {
  if (!isListingId(listingId) || !(await houseExists(listingId))) return null;
  await sql(
    `insert into listing_votes (listing_id, voter_key, voter_name, choice)
     values (?, ?, ?, ?)
     on conflict (listing_id, voter_key) do update set
       voter_name = excluded.voter_name,
       choice = excluded.choice,
       updated_at = datetime('now')`,
    [listingId, voterKey, voterName, choice],
  );
  return votesFor(listingId);
}

export async function clearVote(listingId: string, voterKey: string): Promise<Vote[] | null> {
  if (!isListingId(listingId) || !(await houseExists(listingId))) return null;
  await sql("delete from listing_votes where listing_id = ? and voter_key = ?", [listingId, voterKey]);
  return votesFor(listingId);
}

export async function removeVotes(listingId: string): Promise<void> {
  if (!isListingId(listingId)) return;
  await sql("delete from listing_votes where listing_id = ?", [listingId]);
}
