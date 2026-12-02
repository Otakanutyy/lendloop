import type { Category } from "@/convex/model/domain";
import { CategoryIcon } from "./CategoryIcon";

type Slot = { category: Category; label: string; out?: string; lifts?: boolean };

const SLOTS: Slot[] = [
  { category: "power_tools", label: "Drill" },
  { category: "hand_tools", label: "Hammer", out: "Back Sat", lifts: true },
  { category: "ladders", label: "Ladder" },
  { category: "camping", label: "Tent", out: "Back Sun" },
  { category: "garden", label: "Shovel" },
  { category: "kitchen", label: "Stock pot" },
];

function Hook() {
  return <span aria-hidden className="mx-auto block h-3 w-1.5 rounded-b-full bg-chalk/70" />;
}

/**
 * The landing illustration. Tools that are in hang as solid tags; a tool that
 * is out leaves its painted outline and a due-back tag. On load, the hammer
 * lifts off the board to show the idea once.
 */
export function ShadowBoard() {
  return (
    <figure className="pegboard on-board relative overflow-hidden rounded-3xl p-5 sm:p-7">
      <div className="grid grid-cols-3 gap-x-3 gap-y-5 sm:gap-x-5 sm:gap-y-7">
        {SLOTS.map((slot) => (
          <div key={slot.label} className="flex flex-col items-center">
            <Hook />
            <div className="relative mt-1 aspect-square w-full max-w-28">
              {slot.out ? (
                <>
                  <div className="absolute inset-0 grid place-items-center rounded-2xl border-[2.5px] border-dashed border-signal/90">
                    <CategoryIcon
                      category={slot.category}
                      strokeWidth={1.6}
                      strokeDasharray="3 3"
                      className="size-1/2 text-signal"
                    />
                  </div>
                  <span
                    className={`absolute -bottom-2 -right-1 rounded-md bg-signal px-1.5 py-0.5 text-[0.7rem] font-bold text-ink shadow-sm sm:text-xs ${
                      slot.lifts ? "animate-tag-in" : "-rotate-6"
                    }`}
                  >
                    {slot.out}
                  </span>
                </>
              ) : null}
              {!slot.out || slot.lifts ? (
                <div
                  className={`absolute inset-0 grid place-items-center rounded-2xl bg-chalk text-board shadow-[0_6px_0_rgb(0_0_0/0.18)] ${
                    slot.lifts ? "animate-lift" : ""
                  }`}
                >
                  <CategoryIcon category={slot.category} strokeWidth={1.6} className="size-1/2" />
                </div>
              ) : null}
            </div>
            <span className="mt-3 text-xs font-semibold text-chalk/85 sm:text-sm">{slot.label}</span>
          </div>
        ))}
      </div>
      <figcaption className="mt-6 flex flex-wrap gap-x-5 gap-y-2 border-t border-chalk/20 pt-4 text-sm text-chalk">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden className="size-3.5 rounded-[3px] bg-chalk" />
          Hanging: free to borrow
        </span>
        <span className="inline-flex items-center gap-2">
          <span aria-hidden className="size-3.5 rounded-[3px] border-2 border-dashed border-signal" />
          Outline: out with a neighbor
        </span>
      </figcaption>
    </figure>
  );
}
