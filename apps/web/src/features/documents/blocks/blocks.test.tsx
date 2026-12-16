import {
  BLOCK_REGISTRY,
  BLOCK_TYPES,
  type Block,
  type DocumentWithBlocks,
  stampNewBlock,
  validateBlockInput,
} from "@notes/schema";
import { render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ToastProvider } from "../../../components/ui/toast";
import { DocumentView } from "../DocumentView";
import { AGENT, guideDocument } from "../store/fixture";
import { mockId } from "../store/mock-pages";
import { MockDocumentStore } from "../store/mock-store";

function docOf(blocks: Block[], n = 9): DocumentWithBlocks {
  return {
    ...guideDocument(),
    id: mockId("doc", n),
    title: "Test document",
    blocks,
    blockIds: blocks.map((b) => b.id),
  };
}

function exampleBlock(type: (typeof BLOCK_TYPES)[number], i: number): Block {
  const result = validateBlockInput(BLOCK_REGISTRY[type].example, { writer: "agent" });
  if (!result.ok) throw new Error(`example ${type} invalid`);
  return stampNewBlock(result.block, { actor: AGENT, id: mockId("blk", 900 + i) });
}

async function show(doc: DocumentWithBlocks) {
  const store = new MockDocumentStore({ latency: 0, documents: [doc] });
  render(
    <ToastProvider>
      <DocumentView store={store} documentId={doc.id} initialMode="read" />
    </ToastProvider>,
  );
  await screen.findByRole("heading", { level: 1 });
  return store;
}

describe("block renderers", () => {
  it("renders the registry's example of every block type", async () => {
    const blocks = BLOCK_TYPES.map(exampleBlock);
    await show(docOf(blocks));
    for (const type of BLOCK_TYPES) {
      const el = document.querySelector(`[data-testid="block"][data-type="${type}"]`);
      expect(el, type).not.toBeNull();
      expect(el?.querySelector('[data-testid="unknown-block"]'), type).toBeNull();
    }
    // Spot checks of what each renderer shows.
    expect(
      screen.getByRole("heading", { name: "Beta-adrenergic antagonists" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Drug card: metoprolol")).toBeInTheDocument();
    expect(screen.getByLabelText("Mnemonic: BAD")).toBeInTheDocument();
    // The example cites an invented file, so the image shows as unavailable; the labels stay.
    expect(screen.getByText("β1: heart")).toBeInTheDocument();
    expect(screen.getAllByText("This page is unavailable").length).toBeGreaterThan(0);
    expect(screen.getByTestId("mind-map")).toBeInTheDocument();
    expect(screen.getByRole("separator", { name: "Section break" })).toBeInTheDocument();
    expect(screen.getByText("Practice question")).toBeInTheDocument();
  });

  it("shows an outside reference as its own chip, apart from her sources, and lists it once", async () => {
    const input = validateBlockInput(
      {
        type: "paragraph",
        content: { text: "Checked against an emergency dosing chart." },
        references: [{ title: "DoseDex", url: "https://www.pharmguides.com/dosedex/" }],
      },
      { writer: "agent" },
    );
    if (!input.ok) throw new Error("invalid");
    const block = stampNewBlock(input.block, { actor: AGENT, id: mockId("blk", 990) });
    await show(docOf([block, { ...block, id: mockId("blk", 991) }]));
    const chips = screen.getAllByTestId("outside-ref");
    expect(chips[0]).toHaveTextContent("PharmGuides · DoseDex");
    expect(chips[0]).toHaveAttribute("href", "https://www.pharmguides.com/dosedex/");
    expect(chips[0]).toHaveAttribute("target", "_blank");
    expect(chips[0]).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.queryByTestId("cite-chip")).toBeNull();
    expect(screen.queryByText("Not from your notes")).toBeNull();
    const group = screen.getByTestId("outside-references");
    expect(within(group).getAllByTestId("outside-ref")).toHaveLength(1);
    expect(group).toHaveTextContent("used 2 times");
  });

  it("renders the beta-blocker guide: trust signals, chips, flags and references", async () => {
    const guide = guideDocument();
    await show(docOf(guide.blocks));
    expect(screen.getAllByText("Not from your notes").length).toBeGreaterThanOrEqual(2);
    // Inline flag on the flagged word, and the drug card's dose flag.
    expect(screen.getAllByTestId("flag-mark").map((el) => el.textContent)).toContain("bisoprolol");
    const dosing = screen.getByTestId("drug-dosingNotes");
    expect(within(dosing).getAllByTestId("flag-indicator").length).toBe(2);
    expect(within(dosing).getAllByTestId("cite-chip").length).toBeGreaterThan(0);
    // References are numbered without gaps.
    const refs = screen.getAllByTestId("reference");
    expect(refs[0]).toHaveTextContent(/^1/);
    expect(refs.at(-1)).toHaveTextContent(new RegExp(`^${refs.length}`));
    // The trashed and deleted sources say so.
    await waitFor(() => expect(screen.getByText(/Source in the trash/)).toBeInTheDocument(), {
      timeout: 5000,
    });
    expect(screen.getByText("Source deleted")).toBeInTheDocument();
  });

  it("shows bold and highlight in titles and labels, heavier where the text is already bold", async () => {
    const bold = (text: string) => [{ text, bold: true }];
    const lit = (text: string) => [{ text, highlight: "yellow" }];
    const make = (raw: unknown, i: number) => {
      const input = validateBlockInput(raw, { writer: "user" });
      if (!input.ok) throw new Error(JSON.stringify(input.problems));
      return stampNewBlock(input.block, { actor: AGENT, id: mockId("blk", 960 + i) });
    };
    const blocks = [
      {
        type: "comparison_table",
        content: {
          title: bold("Beta blockers"),
          attributes: [bold("Selectivity"), lit("Lipid soluble")],
          rows: [
            { subject: lit("Atenolol"), cells: ["β1", "No"] },
            { subject: "Propranolol", cells: ["β1 and β2", "Yes"] },
          ],
        },
      },
      { type: "callout", content: { kind: "tip", title: bold("Remember"), text: "x" } },
      { type: "quote", content: { text: "Never stop abruptly.", attribution: lit("Dr Patel") } },
      { type: "table", content: { rows: [["a"]], caption: bold("Doses") } },
      {
        type: "mnemonic",
        content: {
          device: bold("BAD"),
          topic: "Cautions",
          parts: [{ key: lit("B"), meaning: "x" }],
        },
      },
    ].map(make);
    await show(docOf(blocks));

    const strong = (text: string) =>
      [...document.querySelectorAll("strong")].find((el) => el.textContent === text);
    const mark = (text: string) =>
      [...document.querySelectorAll("mark.doc-hl")].find((el) => el.textContent === text);

    // The comparison's title and a heading of it, bold; a heading and a row name, highlighted.
    const comparison = screen.getByTestId("comparison-table");
    expect(strong("Beta blockers")?.closest(".doc-compare-title")).not.toBeNull();
    expect(strong("Selectivity")?.closest("th.doc-compare-head")).not.toBeNull();
    expect(comparison.contains(strong("Selectivity") ?? null)).toBe(true);
    expect(mark("Lipid soluble")?.closest("th.doc-compare-head")).not.toBeNull();
    expect(mark("Atenolol")?.closest('th[scope="row"]')).not.toBeNull();
    // The callout's title, the quote's attribution, the table's caption, the mnemonic's device and letter.
    expect(strong("Remember")?.closest(".doc-callout-title")).not.toBeNull();
    expect(mark("Dr Patel")?.closest("figcaption")).not.toBeNull();
    expect(strong("Doses")?.closest("figcaption")).not.toBeNull();
    expect(screen.getByRole("region", { name: "Table: Doses" })).toBeInTheDocument();
    expect(strong("BAD")?.closest(".doc-mnemonic-device")).not.toBeNull();
    expect(mark("B")?.closest(".doc-mnemonic-key")).not.toBeNull();
    // Names read by screen readers stay the plain words.
    expect(screen.getByLabelText("Mnemonic: BAD")).toBeInTheDocument();
  });

  it("shows an unknown block type as a fallback, never a crash", async () => {
    const strange = {
      ...exampleBlock("paragraph", 0),
      id: mockId("blk", 950),
      type: "flowchart",
    } as unknown as Block;
    await show(docOf([exampleBlock("heading", 1), strange]));
    expect(screen.getByTestId("unknown-block")).toHaveTextContent("flowchart");
    expect(
      screen.getByRole("heading", { name: "Beta-adrenergic antagonists" }),
    ).toBeInTheDocument();
  });
});
