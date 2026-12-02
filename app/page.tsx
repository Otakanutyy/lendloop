import { HeroActions } from "@/components/HeroActions";
import { PublicShelf } from "@/components/PublicShelf";
import { Wordmark } from "@/components/Wordmark";

export default function HomePage() {
  return (
    <div className="mx-auto max-w-5xl px-5 sm:px-8">
      <header className="flex items-center justify-between py-5">
        <Wordmark />
        <HeroActions />
      </header>

      <section className="grid gap-10 pb-16 pt-14 sm:pt-20 lg:grid-cols-[1fr_auto] lg:items-end">
        <div>
          <h1 className="max-w-[14ch] text-5xl font-extrabold leading-[0.95] tracking-tight sm:text-7xl">
            Borrow what you need. Lend what you don&apos;t.
          </h1>
          <p className="mt-6 max-w-xl text-lg text-ink-soft">
            The drill you used once last spring could build a neighbor&apos;s bookshelf this
            weekend. LendLoop lets neighbors share the tools already sitting in their sheds: list
            yours, ask for theirs, give it back on time.
          </p>
        </div>
        <div className="hidden pb-3 lg:block" aria-hidden>
          <span className="stamp rotate-[-8deg]! px-4! py-2! text-2xl text-ink">Returned with thanks</span>
        </div>
      </section>

      <section aria-labelledby="shelf-heading" className="pb-24">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="shelf-heading" className="text-2xl font-bold">
            On the shelf right now
          </h2>
          <p className="text-sm text-muted">Names and categories only. Sign in to see who&apos;s lending.</p>
        </div>
        <PublicShelf />
      </section>
    </div>
  );
}
