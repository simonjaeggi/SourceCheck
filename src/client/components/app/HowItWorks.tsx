/**
 * "How it works": the logic behind the app as small diagrams. Boxes are ordinary HTML laid
 * out with CSS grid; react-archer draws the arrows between them (as in the Tasks app).
 * Each diagram has its own legend, so a colour always says what it means right there.
 */

import { ClipboardCheck, PencilLine } from "lucide-react";
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from "react";
import { ArcherContainer, type ArcherContainerRef, ArcherElement } from "react-archer";
import { fetchModels } from "@/lib/assess.ts";
import { cn } from "@/lib/utils.ts";
import type { ModelOption } from "../../../shared/models.ts";
import { openIntro } from "./IntroWizard.tsx";
import { signalLabel, TrafficLight } from "./TrafficLight.tsx";

type Relation = NonNullable<ComponentProps<typeof ArcherElement>["relations"]>[number];

// ── Building blocks ──────────────────────────────────────────────────────────

type Tone = "plain" | "question" | "found" | "maybe" | "none" | "web" | "mine" | "openalex" | "off";

const TONE: Record<Tone, string> = {
  plain: "border-border bg-card",
  question: "border-dashed border-muted-foreground/60 bg-background",
  found: "border-signal-green bg-[color-mix(in_oklch,var(--signal-green)_16%,var(--card))]",
  maybe: "border-signal-amber bg-[color-mix(in_oklch,var(--signal-amber)_18%,var(--card))]",
  none: "border-signal-red bg-[color-mix(in_oklch,var(--signal-red)_14%,var(--card))]",
  web: "border-muted-foreground/50 bg-muted",
  mine: "border-primary bg-[color-mix(in_oklch,var(--primary)_14%,var(--card))]",
  openalex: "border-signal-green bg-[color-mix(in_oklch,var(--signal-green)_16%,var(--card))]",
  off: "border-muted-foreground/40 bg-muted text-muted-foreground",
};

/** An arrow from this box to another; a label sits on the line. */
const rel = (
  targetId: string,
  from: Relation["sourceAnchor"],
  to: Relation["targetAnchor"],
  label?: string,
): Relation => ({
  targetId,
  sourceAnchor: from,
  targetAnchor: to,
  ...(label
    ? {
        label: (
          <span className="bg-card text-muted-foreground rounded px-1 text-[11px] leading-none whitespace-nowrap">
            {label}
          </span>
        ),
      }
    : {}),
});

function Box({
  id,
  tone = "plain",
  relations = [],
  className,
  children,
}: {
  id: string;
  tone?: Tone;
  relations?: Relation[];
  className?: string;
  children: ReactNode;
}) {
  return (
    <ArcherElement id={id} relations={relations}>
      <div className={cn("rounded-lg border px-3 py-2 text-sm leading-snug", TONE[tone], className)}>{children}</div>
    </ArcherElement>
  );
}

/** An outcome: short, rounded, coloured. */
function Chip({
  id,
  tone,
  relations,
  children,
}: {
  id: string;
  tone: Tone;
  relations?: Relation[];
  children: ReactNode;
}) {
  return (
    <Box id={id} tone={tone} relations={relations} className="rounded-full px-3.5 py-1.5 text-center font-medium">
      {children}
    </Box>
  );
}

function Step({ n, title, children }: { n?: number; title: string; children?: ReactNode }) {
  return (
    <>
      <p className="font-medium">
        {n != null && <span className="text-muted-foreground mr-1.5 tabular-nums">{n}.</span>}
        {title}
      </p>
      {children && <div className="text-muted-foreground mt-1 text-xs leading-relaxed">{children}</div>}
    </>
  );
}

const readArrowColour = () =>
  getComputedStyle(document.documentElement).getPropertyValue("--muted-foreground").trim() || "#888";

/** Arrow colour from the palette; follows palette and light/dark changes. */
function useArrowColour() {
  const [colour, setColour] = useState(readArrowColour);
  useEffect(() => {
    const obs = new MutationObserver(() => setColour(readArrowColour()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode", "data-palette"] });
    return () => obs.disconnect();
  }, []);
  return colour;
}

/** One diagram with its legend. The arrows are redrawn whenever the layout changes size. */
function Diagram({
  label,
  legend,
  minWidth = 560,
  children,
}: {
  label: string;
  legend?: [Tone, string][];
  minWidth?: number;
  children: ReactNode;
}) {
  const ref = useRef<ArcherContainerRef>(null);
  const box = useRef<HTMLDivElement>(null);
  const colour = useArrowColour();
  useEffect(() => {
    if (!box.current) return;
    const obs = new ResizeObserver(() => ref.current?.refreshScreen());
    obs.observe(box.current);
    return () => obs.disconnect();
  }, []);
  return (
    <figure className="bg-card flex flex-col gap-3 rounded-xl border px-4 py-5 shadow-xs">
      <div className="overflow-x-auto" ref={box}>
        <div role="img" aria-label={label} style={{ minWidth }}>
          <ArcherContainer
            ref={ref}
            strokeColor={colour}
            strokeWidth={1.5}
            endShape={{ arrow: { arrowLength: 5, arrowThickness: 5 } }}
            lineStyle="angle"
          >
            {children}
          </ArcherContainer>
        </div>
      </div>
      {legend && (
        <figcaption className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1.5 border-t pt-3 text-xs">
          {legend.map(([tone, text]) => (
            <span key={text} className="inline-flex items-center gap-1.5">
              <span className={cn("inline-block size-3 rounded-sm border", TONE[tone])} aria-hidden />
              {text}
            </span>
          ))}
        </figcaption>
      )}
    </figure>
  );
}

// ── The diagrams ─────────────────────────────────────────────────────────────

function Overview() {
  const steps = [
    "Your list (text or BibTeX)",
    "OpenAlex lookup",
    "Source list",
    "AI assessment: traffic light and ratings",
  ];
  return (
    <Diagram label="Your list, then the OpenAlex lookup, then the source list, then the AI assessment">
      <div className="grid grid-cols-4 gap-8">
        {steps.map((s, i) => (
          <Box
            key={s}
            id={`ov${i}`}
            relations={i < steps.length - 1 ? [rel(`ov${i + 1}`, "right", "left")] : []}
            className="flex h-full items-center justify-center text-center"
          >
            {s}
          </Box>
        ))}
      </div>
    </Diagram>
  );
}

function Matching() {
  return (
    <Diagram
      label="Each reference goes through five steps and ends as found, web source, possible match or not found"
      minWidth={620}
      legend={[
        ["found", "found in OpenAlex"],
        ["maybe", "you decide"],
        ["none", "not found"],
        ["web", "web source"],
        ["question", "a check"],
      ]}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_170px] items-center gap-x-16 gap-y-10">
        <Box id="m1" tone="question" relations={[rel("m1y", "right", "left", "yes"), rel("m2", "bottom", "top", "no")]}>
          <Step n={1} title="Does the reference have a DOI?">
            Either in the reference itself, or added by you in its details.
          </Step>
        </Box>
        <div className="flex flex-col gap-1">
          <Chip id="m1y" tone="found">
            Found
          </Chip>
          <p className="text-muted-foreground text-center text-[11px]">OpenAlex knows the DOI</p>
        </div>

        <Box id="m2" tone="question" relations={[rel("m2y", "right", "left", "yes"), rel("m3", "bottom", "top", "no")]}>
          <Step n={2} title="Is it a web page?">
            A text check on the reference: it has a link, the link does not go to a publisher, library or preprint site
            (such as doi.org, arxiv.org, sciencedirect.com, springer.com), and the text names no journal, conference,
            volume, pages, ISBN or publisher.
          </Step>
        </Box>
        <div className="flex flex-col gap-1">
          <Chip id="m2y" tone="web">
            Web source
          </Chip>
          <p className="text-muted-foreground text-center text-[11px]">listed, not looked up</p>
        </div>

        <Box id="m3" relations={[rel("m4", "bottom", "top")]}>
          <Step n={3} title="Search OpenAlex with the title">
            Takes OpenAlex's 8 best hits for the reference's title. A reference whose DOI OpenAlex doesn't know comes
            here straight from step 1.
          </Step>
        </Box>
        <div />

        <Box id="m4" relations={[rel("m5", "bottom", "top")]}>
          <Step n={4} title="Rule out records that cannot be your source">
            Notices rather than works (corrections, retractions, tables of contents, peer-review reports); anything
            published after the year you accessed the source; an upload to a repository such as Zenodo or arXiv whose
            authors don't match yours.
          </Step>
        </Box>
        <div />

        <Box
          id="m5"
          tone="question"
          relations={[rel("m5a", "right", "left"), rel("m5b", "right", "left"), rel("m5c", "right", "left")]}
        >
          <Step n={5} title="Compare each remaining record with your reference">
            <b className="text-foreground font-medium">Title:</b> (almost) the same words, nothing missing and nothing
            extra; word order and capitals don't matter.
            <br />
            <b className="text-foreground font-medium">Plus one more:</b> an author's surname, the year (±1), or the
            journal or conference name. A year more than one off counts against the match.
          </Step>
        </Box>
        <div className="flex flex-col gap-1">
          <Chip id="m5a" tone="found">
            Found
          </Chip>
          <p className="text-muted-foreground mb-2 text-center text-[11px]">title and one more agree</p>
          <Chip id="m5b" tone="maybe">
            Possible match
          </Chip>
          <p className="text-muted-foreground mb-2 text-center text-[11px]">
            only the title agrees, or it is just close
          </p>
          <Chip id="m5c" tone="none">
            Not found
          </Chip>
          <p className="text-muted-foreground text-center text-[11px]">nothing close enough</p>
        </div>
      </div>
    </Diagram>
  );
}

/** "Add details" in running text: bold with its pencil icon, so it reads as the button it is. */
function AddDetails() {
  return (
    <b className="text-foreground inline-flex items-baseline gap-1 font-semibold whitespace-nowrap">
      <PencilLine className="size-3 self-center" aria-hidden />
      Add details
    </b>
  );
}

/** A button as it looks in the app, so the diagram points at something you can find. */
function UiButton({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <span className="bg-background inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold whitespace-nowrap shadow-xs [&_svg]:size-3.5">
      {icon}
      {children}
    </span>
  );
}

const toEnd = [rel("end", "right", "left")];
const Middle = ({ id, caption, children }: { id: string; caption?: string; children: ReactNode }) => (
  <div className="flex flex-col gap-0.5">
    <ArcherElement id={id} relations={toEnd}>
      <div className="flex w-[150px] items-center">
        {children}
        {/* continues the arrow from the end of the button to the shared anchor, so no line floats */}
        <span className="bg-muted-foreground h-[1.5px] min-w-2 flex-1" aria-hidden />
      </div>
    </ArcherElement>
    {caption && <span className="text-muted-foreground pl-1 text-[11px]">{caption}</span>}
  </div>
);

/**
 * One row per result, all ending in a single "can be assessed". Every middle item has the same
 * width, so all lines leave from the same x and share one clean vertical line into the end;
 * captions sit under the buttons, out of the lines' way.
 */
function Outcomes() {
  return (
    <Diagram
      label="Found sources can be assessed right away; possible matches, not found and web sources first need Use this match or Add details"
      legend={[
        ["found", "found in OpenAlex"],
        ["maybe", "possible match"],
        ["none", "not found"],
        ["web", "web source"],
      ]}
    >
      <div className="grid grid-cols-[140px_150px_minmax(0,1fr)] items-center gap-x-10 gap-y-6">
        <Chip id="r1" tone="found" relations={[rel("a1", "right", "left")]}>
          Found
        </Chip>
        <Middle id="a1">
          <span className="text-muted-foreground pr-2 pl-1 text-xs whitespace-nowrap">nothing to do</span>
        </Middle>
        <div className="row-span-4 flex h-full items-center justify-end">
          <ArcherElement id="end">
            <div className="bg-card flex items-center gap-1.5 rounded-lg border-2 px-3 py-2 text-sm font-semibold whitespace-nowrap">
              <ClipboardCheck className="text-signal-green size-4" />
              can be assessed
            </div>
          </ArcherElement>
        </div>

        <Chip id="r2" tone="maybe" relations={[rel("a2a", "right", "left"), rel("a2b", "right", "left")]}>
          Possible match
        </Chip>
        <div className="flex flex-col gap-3">
          <Middle id="a2a" caption="if it is the work you cite">
            <UiButton>Use this match</UiButton>
          </Middle>
          <Middle id="a2b" caption="if it is not">
            <UiButton icon={<PencilLine />}>Add details</UiButton>
          </Middle>
        </div>

        <Chip id="r3" tone="none" relations={[rel("a3", "right", "left")]}>
          Not found
        </Chip>
        <Middle id="a3" caption="paste its DOI, or fill in the facts">
          <UiButton icon={<PencilLine />}>Add details</UiButton>
        </Middle>

        <Chip id="r4" tone="web" relations={[rel("a4", "right", "left")]}>
          Web source
        </Chip>
        <Middle id="a4" caption="fill in the facts">
          <UiButton icon={<PencilLine />}>Add details</UiButton>
        </Middle>
      </div>
    </Diagram>
  );
}

/** Two inputs, one result: OpenAlex's record and your details flow into what the AI gets. */
function Facts() {
  return (
    <Diagram
      label="OpenAlex's record and your details together make up what the AI gets; your details win"
      legend={[
        ["openalex", "from OpenAlex"],
        ["mine", "from you"],
      ]}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-center gap-x-28 gap-y-6">
        <Box id="f1" tone="openalex" relations={[rel("f3", "right", "left", "fills the gaps")]}>
          <Step title="OpenAlex's record">
            Only for sources found in OpenAlex: type, venue, authors, year, peer review, citations, link, abstract.
          </Step>
        </Box>
        <div className="row-span-2 flex h-full items-center">
          <Box id="f3" className="w-full border-2">
            <Step title="What the AI gets">
              <ul className="mt-0.5 list-disc pl-4">
                <li>your reference (for BibTeX, a line built from the entry)</li>
                <li>your thesis context</li>
                <li>how the source is used, if you said so</li>
                <li>the facts: type, venue, authors, year, peer review, venue metric, citations, link, abstract</li>
              </ul>
            </Step>
          </Box>
        </div>
        <Box id="f2" tone="mine" relations={[rel("f3", "right", "left", "wins")]}>
          <Step title="Your details">
            What you filled in with <AddDetails /> or a ::: details block.
          </Step>
        </Box>
      </div>
    </Diagram>
  );
}

function Verdict() {
  return (
    <Diagram label="The verdict sets the traffic light; the criterion ratings give the score">
      <div className="grid grid-cols-2 gap-x-10 gap-y-10">
        <div className="col-span-2 flex justify-center">
          <Box id="v0" className="text-center" relations={[rel("v1", "bottom", "top"), rel("v2", "bottom", "top")]}>
            The AI's answer
          </Box>
        </div>
        <Box id="v1" relations={[rel("vl", "bottom", "top")]}>
          <Step title="An overall verdict = the traffic light">It weighs the criteria for how the source is used.</Step>
        </Box>
        <Box id="v2" relations={[rel("vs", "bottom", "top")]}>
          <Step title="Eight ratings, one per criterion">
            Each becomes a number: very good 10, good 8, … very weak 0. “No rating” is skipped, not counted as 0.
          </Step>
        </Box>
        <ArcherElement id="vl">
          <div className="flex flex-col gap-2">
            <div className="flex justify-center gap-6">
              {(["green", "amber", "red"] as const).map((sig) => (
                <div key={sig} className="flex flex-col items-center gap-1.5">
                  <TrafficLight signal={sig} />
                  <span className="text-xs">{signalLabel(sig)}</span>
                </div>
              ))}
            </div>
            <p className="text-muted-foreground text-center text-xs">shown in the list, the detail panel and Compare</p>
          </div>
        </ArcherElement>
        <Box id="vs" className="self-start text-center">
          <p className="font-medium">Score = their average</p>
          <p className="text-muted-foreground text-xs">
            in the detail panel next to the chart, and in Compare; not in the list
          </p>
        </Box>
      </div>
    </Diagram>
  );
}

/** The models the server offers right now, read the same way as the model picker. */
function OfferedModels() {
  const [list, setList] = useState<{ models: ModelOption[]; default: string[] } | null | undefined>(undefined);
  useEffect(() => {
    fetchModels().then(setList);
  }, []);
  const name = (id: string) => (list?.models.find((m) => m.id === id)?.name ?? id).replace(/\s*\(free\)$/i, "");
  if (list === undefined) return <p className="text-muted-foreground text-sm">Loading the current list…</p>;
  if (!list?.models.length)
    return <p className="text-muted-foreground text-sm">The current list could not be loaded from OpenRouter.</p>;
  return (
    <div className="bg-card rounded-xl border px-4 py-3 text-sm shadow-xs">
      <p className="text-muted-foreground mb-1.5 text-xs">Offered right now</p>
      <ul className="flex flex-col gap-1">
        {list.models.map((m) => (
          <li key={m.id} className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-medium">{name(m.id)}</span>
            {m.reasoning_always && <span className="text-muted-foreground text-xs">always reasons</span>}
            <code className="text-muted-foreground text-xs">{m.id}</code>
          </li>
        ))}
      </ul>
      {list.default.length > 0 && (
        <p className="text-muted-foreground mt-2 text-xs">Default tries {list.default.map(name).join(", then ")}.</p>
      )}
    </div>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

function Points({ items }: { items: ReactNode[] }) {
  return (
    <ul className="text-muted-foreground flex list-disc flex-col gap-1 pl-5 text-sm leading-relaxed">
      {items.map((x, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed text, never reordered
        <li key={i}>{x}</li>
      ))}
    </ul>
  );
}

export function HowItWorks() {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">How SourceCheck works</h1>
        <p className="text-muted-foreground text-sm leading-relaxed">
          What happens between pasting a reference list and seeing a traffic light, and the rules behind the parts that
          are easy to misread.
        </p>
        <p className="text-sm">
          New here?{" "}
          <button
            type="button"
            onClick={openIntro}
            className="text-primary font-medium underline-offset-2 hover:underline"
          >
            Show the intro
          </button>{" "}
          for a quick tour of the main steps.
        </p>
      </header>

      <Section title="From list to assessment">
        <Overview />
        <Points
          items={[
            "The lookup is plain code, no AI: it follows fixed rules, so a reference is always judged the same way. Only the assessment uses AI.",
            "Your list, details and results are not saved anywhere: they live in this browser tab until you reload it.",
          ]}
        />
      </Section>

      <Section title="Matching a reference to OpenAlex">
        <Matching />
        <Points
          items={[
            "Every reference goes through the steps from top to bottom and stops at the first result it reaches.",
            "Web pages are not searched: a title search for a documentation page mostly turns up unrelated papers that share a few words.",
            "Not found does not mean made up. Many reports and web pages are simply not in OpenAlex; check them by hand.",
          ]}
        />
      </Section>

      <Section title="What you can do with each result">
        <Outcomes />
        <Points
          items={[
            <>
              <b className="text-foreground font-medium">Use this match</b> and <AddDetails /> are in the box below the
              source list; for web sources, <AddDetails /> sits where the Assess button would be.
            </>,
            <>
              A source you describe with <AddDetails /> is marked &ldquo;Added by you&rdquo;. If you give a DOI that
              OpenAlex knows, it becomes a normal found source instead.
            </>,
            "A reference with neither an OpenAlex record nor your details is never rated.",
          ]}
        />
      </Section>

      <Section title="Which facts the AI gets">
        <Facts />
        <p className="text-muted-foreground text-sm">For example, for a paper found in OpenAlex:</p>
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground text-left text-xs">
              <tr>
                <th className="px-3 py-2 font-medium">Fact</th>
                <th className="px-3 py-2 font-medium">OpenAlex has</th>
                <th className="px-3 py-2 font-medium">You entered</th>
                <th className="px-3 py-2 font-medium">The AI gets</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              <tr>
                <td className="px-3 py-2">Citations</td>
                <td className="px-3 py-2">744</td>
                <td className="text-muted-foreground px-3 py-2">nothing</td>
                <td className="px-3 py-2">744</td>
              </tr>
              <tr>
                <td className="px-3 py-2">Venue metric</td>
                <td className="text-muted-foreground px-3 py-2">nothing</td>
                <td className="px-3 py-2">SJR 2025: 0.43</td>
                <td className="px-3 py-2">SJR 2025: 0.43</td>
              </tr>
              <tr>
                <td className="px-3 py-2">Peer review</td>
                <td className="px-3 py-2">yes</td>
                <td className="px-3 py-2">yes, by the conference committee</td>
                <td className="px-3 py-2">yes, by the conference committee</td>
              </tr>
            </tbody>
          </table>
        </div>
        <Points
          items={[
            "For a source you added, only your details exist. Citations then read \u201Cnot indexed in OpenAlex\u201D unless you enter something else.",
            "With \u201Chow the source is used\u201D, relevance is judged for that use; without it, against your thesis context.",
            "Nothing you enter is checked. Changing details clears that source's earlier assessment.",
          ]}
        />
      </Section>

      <Section title="Traffic light and score">
        <Verdict />
        <Points
          items={[
            "The light is the AI's overall verdict, not the lowest rating and not the score. It is what the expert form asks for too.",
            "The two can seem to disagree: one decisive weakness can make a source red despite a high average, and weak criteria that don't matter for the use can leave it amber.",
          ]}
        />
      </Section>

      <Section title="Which AI models you can pick">
        <OfferedModels />
        <Points
          items={[
            <>
              The models come from <b className="text-foreground font-medium">OpenRouter</b>, a service that gives
              access to many AI models. SourceCheck uses only its free ones, so nothing costs money.
            </>,
            <>
              A model is offered when it is free and can answer in a fixed format (<i>structured output</i>), which the
              app needs to read the ratings reliably.
            </>,
            <>
              Most models let their reasoning be switched off. Some{" "}
              <b className="text-foreground font-medium">always reason</b>: they are marked as such, the Reasoning
              switch is greyed out when you pick one, and their results are recorded with reasoning on, also in a test
              run where the switch is off for the other models.
            </>,
            "OpenRouter's free models change every few weeks. The list follows them by itself (checked every hour): new models that fit appear, and ones that are no longer free disappear.",
            <>
              <b className="text-foreground font-medium">Default</b> tries the offered models whose reasoning can be
              switched one after another, Nemotron first while it is offered, so a busy model doesn't stop you. Only if
              none can be switched does it use models that always reason. Picking one model uses only that one, which is
              what test runs need.
            </>,
            "OpenRouter's free routers and model aliases (which pass a request on to some other model) are left out, so every result names the model that really answered.",
          ]}
        />
      </Section>

      <Section title="Edge cases">
        <p className="text-muted-foreground text-sm leading-relaxed">
          The diagrams show the usual path. These are the exceptions they leave out:
        </p>
        <Points
          items={[
            <>
              <b className="text-foreground font-medium">Short titles.</b> A title of fewer than four words must match
              exactly and have an author, the year or the venue agree; otherwise there is no match.
            </>,
            <>
              <b className="text-foreground font-medium">No recognisable title.</b> If the title can't be picked out of
              the reference (it is neither in quotes nor after a year like &ldquo;(2020).&rdquo;), the app can only
              check that the record's title words all appear somewhere in the reference. Short titles are never accepted
              this way.
            </>,
            <>
              <b className="text-foreground font-medium">Year more than one off.</b> This moves a match down one level:
              a clear title with an agreeing author becomes a possible match, and a possible match becomes not found.
            </>,
            <>
              <b className="text-foreground font-medium">The web page check</b> uses a longer list than the examples
              above: close to 50 publisher, library and preprint sites, and words such as transactions, thesis, edition
              or arXiv that mark a published work.
            </>,
            <>
              <b className="text-foreground font-medium">Duplicates.</b> If two references lead to the same OpenAlex
              record, only the first one is kept.
            </>,
            <>
              <b className="text-foreground font-medium">OpenAlex unavailable.</b> If OpenAlex is down or limits the
              app's requests, the affected references are listed under Not found with a note saying so. Analyze again
              later.
            </>,
            <>
              <b className="text-foreground font-medium">Thesis context.</b> Assessing needs your thesis context, the
              topic and research question; until it is filled in, the Assess buttons stay disabled.
            </>,
          ]}
        />
      </Section>

      <Section title="Good to know">
        <Points
          items={[
            "Prompts are fixed in the app's code. The prompt picker only chooses between them, and the chosen one is recorded with every result. The default is few-shot with reasoning off.",
            "Free models are slow and rate limited. Test runs wait out limits and continue by themselves.",
          ]}
        />
      </Section>
    </main>
  );
}
