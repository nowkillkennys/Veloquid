import type { ElementType } from "react";
import { bankInitials } from "@/lib/accounts/tidy";
import { bankGradient, walletStyle } from "@/lib/ui/bank-style";
import { institutionLogo } from "@/lib/ui/institution-logos";
import { cn } from "@/lib/utils";
import { Money } from "./money";

export const logoFor = (...names: (string | null | undefined)[]) => names.map((n) => institutionLogo(n)).find(Boolean) ?? null;

/** Bank tile: the institution logo on a white rounded tile, else initials on the account's wallet colour. */
export function BankTile({ kind, provider, name, size = 40 }: { kind?: string | null; provider?: string | null; name: string; size?: 32 | 40 }) {
  const logo = logoFor(provider, name), box = size === 32 ? "h-8 w-8 rounded-lg" : "h-10 w-10 rounded-xl";
  if (logo) return (
    // eslint-disable-next-line @next/next/no-img-element
    <span aria-hidden className={cn("grid shrink-0 place-items-center bg-white p-1.5 shadow-sm ring-1 ring-black/5", box)}><img src={logo} alt="" className="h-full w-full object-contain" /></span>
  );
  return <span aria-hidden className={cn("grid shrink-0 place-items-center font-bold tracking-[-0.02em] text-white", box, size === 32 ? "text-[11px]" : "text-[13px]")} style={{ background: bankGradient(walletStyle(kind, provider, name)) }}>{bankInitials(provider, name)}</span>;
}

/** What sits on a wallet card: logo tile, name, kind line and the balance. Shared by Home's stack and the account detail header. */
export function WalletCardFace({ name, line, minor, logo, nameAs: Name = "span", wrap = false }: { name: string; line: string; minor: bigint; logo: string | null; nameAs?: ElementType; wrap?: boolean }) {
  return (<>
    <span className="flex min-w-0 items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {logo && <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white p-1.5 shadow-sm"><img src={logo} alt="" className="h-full w-full object-contain" /></span>}
      <span className="min-w-0"><Name className={cn("m-0 block text-lg font-[650] tracking-[-0.01em] sm:text-xl", wrap ? "line-clamp-2 break-words leading-tight" : "truncate")}>{name}</Name><span className="mt-0.5 block text-[13px] opacity-85">{line}</span></span>
    </span>
    <span className="shrink-0 text-[22px] font-semibold tracking-[-0.02em] sm:text-[26px]"><Money minor={minor} pence="text-[15px] font-medium opacity-85" /></span>
  </>);
}

/** A single wallet card (not stacked): the one card allowed on an account's detail. */
export const cardTransitionName = (id: string) => `vq-card-${id.replace(/[^A-Za-z0-9_-]/g, "")}`;
export function WalletCard({ kind, provider, name, line, minor, label, id }: { kind: string; provider?: string | null; name: string; line: string; minor: bigint; label: string; id?: string }) {
  return (
    <div className="vq-wallet" style={{ ["--n" as string]: 1 }}>
      <div role="group" aria-label={label} className="vq-wallet-card" style={{ ["--i" as string]: 0, background: bankGradient(walletStyle(kind, provider, name)), viewTransitionName: id ? cardTransitionName(id) : undefined }}>
        <WalletCardFace name={name} line={line} minor={minor} logo={logoFor(provider, name)} nameAs="h1" wrap />
      </div>
    </div>
  );
}
