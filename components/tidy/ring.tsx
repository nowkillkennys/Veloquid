import type { ReactNode } from "react";
import { Car, House, PiggyBank, Receipt, ShoppingBag, ShoppingBasket, Tag, Utensils, type LucideIcon } from "lucide-react";
import type { RingSlice } from "@/lib/home/tidy";

/** SVG arc geometry on a 240×240 canvas: 0° is the top, clockwise. */
export const polar = (deg: number, r: number) => { const a = ((deg - 90) * Math.PI) / 180; return [120 + r * Math.cos(a), 120 + r * Math.sin(a)] as const; };
export const arc = (from: number, to: number, r: number) => { const [x1, y1] = polar(from, r), [x2, y2] = polar(to, r); return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`; };

const CATEGORY_ICONS: Record<string, LucideIcon> = { Bills: Receipt, Groceries: ShoppingBasket, "Eating out": Utensils, Home: House, Transport: Car, Shopping: ShoppingBag, Income: PiggyBank };
export const iconFor = (name: string) => CATEGORY_ICONS[name] ?? Tag;
const RING_PALETTE = ["#4fb3e0", "#c9d36b", "#e9739a", "#e9a36b", "#a99be8", "#86d3b0", "#e9b44c", "#7aa7e8"];
/** Keeps each slice's own colour, but gives a later slice the next unused palette colour when two would look the same. */
export function distinctColours(colours: string[]): string[] {
  const used = new Set<string>(), out: string[] = [];
  for (const c of colours) {
    const key = c.trim().toLowerCase();
    if (!used.has(key)) { used.add(key); out.push(c); continue; }
    const next = RING_PALETTE.find((p) => !used.has(p)) ?? c;
    used.add(next); out.push(next);
  }
  return out;
}

const RR = 78, RSW = 14, RGAP = 3.5;
/** "Where it went" ring of category slices with icons; the centre holds one amount (≈ 26px, never a headline). */
export function Ring({ slices, cats, label, children, className = "mx-auto mb-6" }: { slices: RingSlice[]; cats: { name: string; color: string; iconName?: string }[]; label: string; children: ReactNode; className?: string }) {
  const drawn = slices.map((s, i) => ({ s, c: cats[i] })).filter((x) => x.s.end > x.s.start);
  return (
    <div role="img" aria-label={label} className={`relative w-[220px] max-w-full ${className}`}>
      <svg viewBox="0 0 220 220" className="block w-full" aria-hidden>
        <g transform="translate(-10 -10)">
          {drawn.length === 0
            ? <circle cx={120} cy={120} r={RR} fill="none" strokeWidth={RSW} stroke="var(--faint)" />
            : drawn.length === 1
              ? <circle cx={120} cy={120} r={RR} fill="none" strokeWidth={RSW} stroke={drawn[0].c.color} />
              : drawn.map(({ s, c }) => {
                const from = s.start + RGAP / 2, to = Math.max(from + 0.01, s.end - RGAP / 2);
                return <path key={c.name} d={arc(from, to, RR)} fill="none" strokeWidth={RSW} strokeLinecap="round" stroke={c.color} />;
              })}
          {drawn.map(({ s, c }) => {
            if (!s.icon) return null;
            const [x, y] = polar(s.mid, RR), Icon = iconFor(c.iconName ?? c.name);
            return <g key={`i${c.name}`}><circle cx={x} cy={y} r={12} fill={c.color} stroke="var(--background)" strokeWidth={2.5} /><Icon x={x - 7} y={y - 7} width={14} height={14} color="#151a2e" strokeWidth={2.2} /></g>;
          })}
        </g>
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-10 text-center">{children}</div>
    </div>
  );
}
