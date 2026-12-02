import { CookingPot, Drill, Hammer, Package, Shovel, SprayCan, Tent, type LucideProps } from "lucide-react";
import type { Category } from "@/convex/model/domain";

/** Lucide has no ladder, so this one is drawn to match its 24px, 2px-stroke grid. */
export function Ladder({ size = 24, strokeWidth = 2, ...props }: LucideProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M7 2 5 22" />
      <path d="M17 2l2 20" />
      <path d="M6.6 6h10.8" />
      <path d="M6.2 10.5h11.6" />
      <path d="M5.8 15h12.4" />
      <path d="M5.4 19.5h13.2" />
    </svg>
  );
}

const ICONS: Record<Category, (props: LucideProps) => React.ReactNode> = {
  power_tools: Drill,
  hand_tools: Hammer,
  garden: Shovel,
  kitchen: CookingPot,
  camping: Tent,
  cleaning: SprayCan,
  ladders: Ladder,
  other: Package,
};

export function CategoryIcon({ category, ...props }: LucideProps & { category: Category }) {
  const Icon = ICONS[category];
  return <Icon aria-hidden {...props} />;
}
