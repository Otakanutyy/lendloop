import { HeroActions } from "@/components/HeroActions";
import { PublicShelf } from "@/components/PublicShelf";
import { ShadowBoard } from "@/components/ShadowBoard";
import { SectionBoundary } from "@/components/ui/States";
import { Wordmark } from "@/components/Wordmark";

const STEPS = [
  {
    title: "Hang what you rarely use",
    body: "List a tool with its condition and anything a neighbor should know. Only the name and category show up here.",
  },
  {
    title: "Ask for the days you need",
    body: "Pick dates and add a note. The lender gets a notification and approves or declines.",
  },
  {
    title: "Bring it back on time",
    body: "You get a reminder the morning after the due date. The lender marks it returned and it's back on the board.",
  },
];

export default function HomePage() {
  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8">
      <header className="flex items-center justify-between gap-4 py-4">
        <Wordmark />
        <div className="hidden sm:block">
          <HeroActions />
        </div>
      </header>

      <main>
        <section className="grid items-center gap-10 pb-16 pt-8 sm:pt-12 lg:grid-cols-[1.1fr_1fr] lg:gap-14 lg:pb-24">
          <div>
            <h1 className="display text-[2.75rem] sm:text-[4rem] lg:text-[4.5rem]">
              Borrow the drill. Lend the ladder.
            </h1>
            <p className="mt-6 max-w-[34rem] text-lg text-muted">
              Most tools sit on a hook all year. LendLoop is a shared board for your street: see
              what neighbors can lend, ask for the days you need, and give it back on time.
            </p>
            <div className="mt-8">
              <HeroActions size="lg" />
            </div>
          </div>
          <ShadowBoard />
        </section>

        <section aria-labelledby="board-heading" className="pb-16 lg:pb-24">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <h2 id="board-heading" className="display text-[1.75rem] sm:text-[2rem]">
              On the board right now
            </h2>
            <p className="text-sm text-muted">Tool names only. Sign in to see who&apos;s lending.</p>
          </div>
          <SectionBoundary title="The board didn't load">
            <PublicShelf />
          </SectionBoundary>
        </section>

        <section aria-labelledby="how-heading" className="border-t border-line py-16 lg:py-20">
          <h2 id="how-heading" className="display mb-8 text-[1.75rem] sm:text-[2rem]">
            How a loan works
          </h2>
          <ol className="grid gap-8 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-4">
                <span
                  aria-hidden
                  className="tabular grid size-10 shrink-0 place-items-center rounded-full border-2 border-board font-bold text-board"
                >
                  {index + 1}
                </span>
                <div>
                  <h3 className="text-lg font-bold">{step.title}</h3>
                  <p className="mt-1 text-muted">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-line py-8 text-sm text-muted">
        <span>LendLoop, a neighborhood tool-lending board.</span>
        <nav aria-label="Project" className="flex flex-wrap gap-x-5 gap-y-2">
          <a className="font-semibold text-ink underline-offset-4 hover:underline" href="/api-docs">
            Integration API
          </a>
          <a
            className="font-semibold text-ink underline-offset-4 hover:underline"
            href="https://github.com/Otakanutyy/lendloop"
            target="_blank"
            rel="noreferrer"
          >
            Source code
          </a>
        </nav>
      </footer>
    </div>
  );
}
