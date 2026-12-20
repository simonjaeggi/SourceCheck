/**
 * The intro as a spotlight tour: the page is dimmed, the part being explained is cut out and
 * outlined, and the step's card sits next to it. Shown once on the first visit in this browser,
 * and again from "Show the intro" on the How it works page (or anywhere via openIntro()).
 * Targets are marked in the app with data-tour="…"; a step without one is a centred card.
 */

import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CircleHelp,
  ClipboardCheck,
  FileText,
  FlaskConical,
  ListChecks,
  PencilLine,
  ScanSearch,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button.tsx";
import { cn } from "@/lib/utils.ts";
import { TrafficLight } from "./TrafficLight.tsx";

const SEEN_KEY = "sourcecheck-intro-seen";
const OPEN_EVENT = "sourcecheck:open-intro";
const GAP = 12; // between the highlight and the card
const EDGE = 16; // minimum distance to the window edge
const PAD = 8; // space around the highlighted part

/** Opens the intro from anywhere (e.g. the How it works page). */
export const openIntro = () => window.dispatchEvent(new Event(OPEN_EVENT));

type Step = { target?: string; icon: ReactNode; title: string; body: ReactNode };

const b = (t: string) => <b className="text-foreground font-medium">{t}</b>;

const STEPS: Step[] = [
  {
    icon: <ClipboardCheck />,
    title: "Welcome to SourceCheck",
    body: (
      <>
        <p>
          SourceCheck checks the sources in a thesis: it looks each reference up in OpenAlex, a large open index of
          scholarly works, and then has an AI rate it against your thesis, criterion by criterion.
        </p>
        <p>This quick tour shows where everything is. It takes a minute.</p>
      </>
    ),
  },
  {
    target: "references",
    icon: <FileText />,
    title: "1. Paste your references",
    body: (
      <>
        <p>One reference per line, or switch to {b("BibTeX")} and paste or upload a .bib file.</p>
        <p>
          Wrong format? {b("Reference list not in the right format?")} below the field gives you a prompt for any
          chatbot to convert it.
        </p>
      </>
    ),
  },
  {
    target: "context",
    icon: <BookOpen />,
    title: "2. Describe your thesis",
    body: (
      <>
        <p>
          Your topic and research question. The AI judges every source against it: relevant, current enough and
          trustworthy for this thesis?
        </p>
        <p>Without it, sources can be looked up but not assessed.</p>
      </>
    ),
  },
  {
    target: "analyze",
    icon: <ScanSearch />,
    title: "3. Analyze sources",
    body: (
      <>
        <p>
          Looks each reference up in OpenAlex. Each one ends up as found, a possible match to confirm, not found, or a
          web source.
        </p>
        <p>
          For anything OpenAlex doesn't have, use{" "}
          <b className="text-foreground inline-flex items-baseline gap-1 font-semibold">
            <PencilLine className="size-3 self-center" />
            Add details
          </b>
          : paste a DOI or enter the facts yourself.
        </p>
      </>
    ),
  },
  {
    target: "results",
    icon: <ListChecks />,
    title: "4. Assess and read the result",
    body: (
      <>
        <p>
          Your sources appear here. {b("Assess")} or {b("Assess all")} has the AI rate them; the traffic light is its
          overall verdict:
        </p>
        <div className="flex justify-center gap-5 py-1">
          {(["green", "amber", "red"] as const).map((s) => (
            <div key={s} className="flex flex-col items-center gap-1 text-xs">
              <TrafficLight signal={s} />
              {s === "green" ? "Suitable" : s === "amber" ? "With reservations" : "Not usable"}
            </div>
          ))}
        </div>
        <p>Click a source for a rating per criterion and {b("What to do next")}.</p>
      </>
    ),
  },
  {
    target: "advanced",
    icon: <FlaskConical />,
    title: "5. For research: Advanced",
    body: (
      <>
        <p>
          Export every result as JSON, and run test runs: several models, several times each, with a CSV that compares
          the runs. The model and prompt pickers sit next to {b("Assess all")}.
        </p>
        <p>Nothing is saved: export before you reload the page.</p>
      </>
    ),
  },
  {
    target: "how",
    icon: <CircleHelp />,
    title: "Want the details?",
    body: (
      <p>
        {b("How it works")} explains the matching rules, which facts the AI gets and what the traffic light means, with
        diagrams. You can restart this tour there.
      </p>
    ),
  },
];

function readSeen() {
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return true; // storage blocked: don't show it on every visit
  }
}

type Rect = { top: number; left: number; width: number; height: number };

/** Bottom edge of the app's sticky header (0 if there is none). */
const headerBottom = () => document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;

/** Where the target is on screen right now (clipped to the window), or null if it isn't there. */
function measure(target?: string): Rect | null {
  if (!target) return null;
  const el = document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!r.width && !r.height) return null;
  // Never reach under the sticky header, unless the part is in the header.
  const floor = el.closest("header") ? 4 : headerBottom() + 4;
  const top = Math.max(r.top - PAD, floor),
    bottom = Math.min(r.bottom + PAD, window.innerHeight - 4);
  return { top, left: r.left - PAD, width: r.width + PAD * 2, height: Math.max(bottom - top, 0) };
}

/** Card position next to the highlight: right, below, above or left, whichever fits; else at the bottom. */
function place(rect: Rect | null, w: number, h: number) {
  const vw = window.innerWidth,
    vh = window.innerHeight;
  const clampX = (x: number) => Math.min(Math.max(x, EDGE), vw - w - EDGE);
  const clampY = (y: number) => Math.min(Math.max(y, EDGE), vh - h - EDGE);
  if (!rect) return { left: (vw - w) / 2, top: Math.max((vh - h) / 2, EDGE) };
  const right = rect.left + rect.width;
  const bottom = rect.top + rect.height;
  if (right + GAP + w <= vw - EDGE) return { left: right + GAP, top: clampY(rect.top) };
  if (bottom + GAP + h <= vh - EDGE) return { left: clampX(rect.left), top: bottom + GAP };
  if (rect.top - GAP - h >= EDGE) return { left: clampX(rect.left), top: rect.top - GAP - h };
  if (rect.left - GAP - w >= EDGE) return { left: rect.left - GAP - w, top: clampY(rect.top) };
  return { left: clampX((vw - w) / 2), top: vh - h - EDGE };
}

export function IntroWizard() {
  const [open, setOpen] = useState(() => !readSeen());
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const s = STEPS[step] ?? (STEPS[0] as Step);
  const last = step === STEPS.length - 1;

  useEffect(() => {
    const show = () => {
      // The tour points at the app, so leave the How it works page first.
      if (window.location.hash === "#how-it-works") window.location.hash = "";
      setStep(0);
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, show);
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* private mode */
    }
  }, []);

  // Bring the target into view, then follow it while the page scrolls or resizes.
  useEffect(() => {
    if (!open) return;
    const el = s.target ? document.querySelector<HTMLElement>(`[data-tour="${s.target}"]`) : null;
    if (el) {
      // Tall parts are scrolled to their top, just under the sticky header; others to the middle.
      const header = headerBottom();
      if (el.offsetHeight > window.innerHeight * 0.6 && !el.closest("header"))
        window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - header - EDGE, behavior: "smooth" });
      else el.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    let frame = 0;
    const start = performance.now();
    const follow = () => {
      setRect(measure(s.target));
      if (performance.now() - start < 800) frame = requestAnimationFrame(follow); // during the smooth scroll
    };
    follow();
    const update = () => setRect(measure(s.target));
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, s.target]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: every step has its own text, so the card changes size
  useLayoutEffect(() => {
    if (!open || !card.current) return;
    const { width, height } = card.current.getBoundingClientRect();
    setPos(place(rect, width, height));
  }, [open, rect, step]);

  useEffect(() => {
    if (!open) return;
    card.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight" && !last) setStep((n) => n + 1);
      if (e.key === "ArrowLeft" && step > 0) setStep((n) => n - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, step, last, close]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[60]" aria-hidden={false}>
      {/* Clicks outside the card do nothing, so the page can't change under the tour. */}
      <div className="absolute inset-0" />
      {rect ? (
        <div
          className="ring-primary pointer-events-none absolute rounded-xl ring-2 transition-[top,left,width,height] duration-300 ease-out"
          style={{ ...rect, boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.5)" }}
        />
      ) : (
        <div className="pointer-events-none absolute inset-0 bg-black/50" />
      )}

      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        tabIndex={-1}
        className="bg-popover text-popover-foreground absolute flex w-[min(360px,calc(100vw-32px))] flex-col gap-4 rounded-xl border p-4 shadow-xl outline-none transition-[left,top] duration-300 ease-out"
        style={pos ?? { left: -9999, top: 0 }}
      >
        <div className="flex items-start gap-3">
          <span className="bg-primary/10 text-primary grid size-8 shrink-0 place-items-center rounded-lg [&_svg]:size-4">
            {s.icon}
          </span>
          <h2 id="tour-title" className="pt-1 text-sm leading-snug font-semibold">
            {s.title}
          </h2>
        </div>
        <div className="text-muted-foreground flex flex-col gap-2 text-sm leading-relaxed">{s.body}</div>
        <div className="flex items-center gap-2">
          <div className="flex gap-1.5">
            {STEPS.map((x, i) => (
              <button
                key={x.title}
                type="button"
                onClick={() => setStep(i)}
                aria-label={`Go to step ${i + 1}`}
                aria-current={i === step ? "step" : undefined}
                className={cn(
                  "h-1.5 rounded-full transition-colors",
                  i === step ? "bg-primary w-5" : "bg-muted-foreground/30 hover:bg-muted-foreground/50 w-1.5",
                )}
              />
            ))}
          </div>
          <div className="ml-auto flex gap-1.5">
            {step === 0 ? (
              <Button variant="ghost" size="sm" onClick={close}>
                Skip
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setStep(step - 1)}>
                <ArrowLeft />
                Back
              </Button>
            )}
            {last ? (
              <Button size="sm" onClick={close}>
                Get started
              </Button>
            ) : (
              <Button size="sm" onClick={() => setStep(step + 1)}>
                {step === 0 ? "Start tour" : "Next"}
                <ArrowRight />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
