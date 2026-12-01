import type { SearchHit } from "@notes/schema";
import { BookMarked, Lightbulb } from "lucide-react";
import { Link } from "react-router";
import { CONCEPT_TYPE_HUE } from "../../lib/roles";
import { useCourseHue } from "../library/courseHue";
import { NodeIcon } from "../library/NodeIcon";
import { nodeTitle } from "../library/NodeRow";
import { nodeHref } from "../library/rules";
import { ExternalLink } from "../references/ExternalLink";
import {
  PassageIcon,
  passageHref,
  passageKey,
  passageSnippet,
  passageTitle,
  ResultRowContent,
  resultRowClass,
} from "./rows";

type AppHit = Exclude<SearchHit, { kind: "reference" }>;

// One group per kind: a kind listed twice would show its hits twice, under the same React key.
export const HIT_GROUPS: Array<{ kind: SearchHit["kind"]; title: string }> = [
  { kind: "node", title: "In your library" },
  { kind: "concept", title: "Drugs and concepts" },
  { kind: "reference", title: "Your saved references" },
  { kind: "block", title: "In your study material" },
  { kind: "margin_note", title: "In your side notes" },
  { kind: "question", title: "In your practice questions" },
  { kind: "page", title: "In your transcripts" },
];

export function hitKey(hit: SearchHit): string {
  if (hit.kind === "node") return hit.node.id;
  if (hit.kind === "concept") return hit.conceptId;
  if (hit.kind === "reference") return hit.referenceId;
  return passageKey(hit);
}

/** Where a hit opens: a library item, a concept, or a passage (see `passageHref`). */
export function hitHref(hit: AppHit, q: string): string {
  if (hit.kind === "node") return nodeHref(hit.node);
  if (hit.kind === "concept") return `/concepts/${hit.conceptId}`;
  return passageHref(hit, q);
}

/** One hit of the header search: a library item, a concept, a passage, or a saved reference. */
export function HitLink({
  hit,
  q,
  onPick,
}: {
  hit: SearchHit;
  q: string;
  onPick: (() => void) | undefined;
}) {
  if (hit.kind === "reference") return <ReferenceHit hit={hit} q={q} onPick={onPick} />;
  return <AppHitLink hit={hit} q={q} onPick={onPick} />;
}

/** A saved reference opens its page outside the app, in a new tab. */
function ReferenceHit({
  hit,
  q,
  onPick,
}: {
  hit: Extract<SearchHit, { kind: "reference" }>;
  q: string;
  onPick: (() => void) | undefined;
}) {
  return (
    <ExternalLink
      href={hit.url}
      icon={false}
      onClick={onPick}
      data-hue="teal"
      data-result
      className={resultRowClass}
    >
      <ResultRowContent
        icon={<BookMarked size={18} aria-hidden />}
        title={hit.title}
        snippet={hit.snippet}
        q={q}
      />
    </ExternalLink>
  );
}

function AppHitLink({
  hit,
  q,
  onPick,
}: {
  hit: AppHit;
  q: string;
  onPick: (() => void) | undefined;
}) {
  const courseColour = useCourseHue(hit.kind === "node" ? hit.node : undefined);
  const hue =
    hit.kind === "node"
      ? courseColour
      : hit.kind === "concept"
        ? CONCEPT_TYPE_HUE[hit.conceptType]
        : null;
  return (
    <Link
      to={hitHref(hit, q)}
      onClick={onPick}
      data-hue={hue ?? (hit.kind === "node" ? "gray" : "accent")}
      data-result
      className={resultRowClass}
    >
      {hit.kind === "node" ? (
        <ResultRowContent
          icon={<NodeIcon kind={hit.node.kind} section={hit.node.section} size={18} />}
          title={nodeTitle(hit.node)}
          snippet={hit.snippet}
          q={q}
        />
      ) : hit.kind === "concept" ? (
        <ResultRowContent
          icon={<Lightbulb size={18} aria-hidden />}
          title={hit.name}
          snippet={hit.snippet}
          q={q}
        />
      ) : (
        <ResultRowContent
          icon={<PassageIcon hit={hit} />}
          title={passageTitle(hit)}
          snippet={passageSnippet(hit)}
          q={q}
        />
      )}
    </Link>
  );
}
