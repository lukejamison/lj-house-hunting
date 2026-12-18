"use client";

import { useEffect, useRef, useState } from "react";
import {
  VOTE_CHOICES,
  choiceLabel,
  normalizeVoterName,
  type Vote,
  type VoteChoice,
} from "@/lib/vote-kinds";

const VOTER_KEY = "shortlist.voter";

export function HouseVotes({
  listingId,
  votes,
  onChange,
}: {
  listingId: string;
  votes: Vote[];
  onChange: (votes: Vote[]) => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef(0);

  useEffect(() => {
    try {
      setName(localStorage.getItem(VOTER_KEY) ?? "");
    } catch {
      setName("");
    }
  }, []);

  const parsed = normalizeVoterName(name);
  const mineKey = parsed.ok ? parsed.key : "";
  const mine = mineKey
    ? votes.find((vote) => {
        const other = normalizeVoterName(vote.name);
        return other.ok && other.key === mineKey;
      })
    : undefined;

  async function choose(choice: VoteChoice) {
    const token = ++request.current;
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setBusy(true);
    setError("");
    const removing = mine?.choice === choice;
    try {
      try {
        localStorage.setItem(VOTER_KEY, parsed.name);
      } catch {
        // The vote still saves for the family. This phone just won't remember the name.
      }
      const response = await fetch(`/api/listings/${listingId}/vote`, {
        method: removing ? "DELETE" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(removing ? { name: parsed.name } : { name: parsed.name, choice }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: unknown; votes?: Vote[] };
      if (token !== request.current) return;
      if (!response.ok || !Array.isArray(data.votes)) {
        throw new Error(typeof data.error === "string" ? data.error : "Couldn't save that vote.");
      }
      onChange(data.votes);
    } catch (caught) {
      if (token !== request.current) return;
      setError(caught instanceof Error ? caught.message : "Couldn't save that vote.");
    } finally {
      if (token === request.current) setBusy(false);
    }
  }

  return (
    <section className="votes">
      <h3>Votes</h3>
      <label className="field">
        <span className="sr-only">Your name</span>
        <input
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            if (error) setError("");
          }}
          placeholder="Your name"
          autoComplete="nickname"
          maxLength={40}
          aria-label="Your name"
        />
      </label>
      <div className="vote-choices" role="group" aria-label="Your vote">
        {VOTE_CHOICES.map((choice) => (
          <button
            key={choice.id}
            type="button"
            className="vote"
            data-choice={choice.id}
            aria-pressed={mine?.choice === choice.id}
            disabled={busy}
            onClick={() => void choose(choice.id)}
          >
            {choice.label}
          </button>
        ))}
      </div>
      <p className="hint">One vote per name. Tap your choice again to take it back.</p>
      {error ? <p className="banner media-error" role="alert">{error}</p> : null}
      {votes.length > 0 ? (
        <ul className="vote-list">
          {votes.map((vote) => {
            const key = normalizeVoterName(vote.name);
            const isMine = key.ok && key.key === mineKey;
            return (
              <li key={key.ok ? key.key : vote.name} className={isMine ? "is-mine" : undefined}>
                <span>{vote.name}</span>
                <span data-choice={vote.choice}>{choiceLabel(vote.choice)}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="hint">No votes yet. Yes, maybe, or no, and the family sees it here.</p>
      )}
    </section>
  );
}
