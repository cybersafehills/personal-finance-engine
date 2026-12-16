import Image from "next/image";
import { institutionInitials, walletLogo, type InstitutionKey } from "../../shared/institutions";
import { PhoneIcon, WalletIcon } from "../icons";

// The one place a bank, telecom or public-service logo is drawn. Always
// decorative: the institution's name is written next to it, so a screen reader
// is not told it twice. Artwork: scripts/generate-provider-logos.mjs.

const TILE = "inline-flex shrink-0 items-center justify-center overflow-hidden";
const shape = (size: number) => ({ width: size, height: size, borderRadius: Math.round(size * 0.27) });

function LogoTile({ logo, size }: { logo: InstitutionKey; size: number }) {
  return (
    // White art tiles need an edge on white surfaces, and dark ones on dark.
    <span aria-hidden="true" style={shape(size)} className={`${TILE} bg-white ring-1 ring-border-subtle`}>
      <Image
        src={`/brand/providers/${logo}.png`}
        alt=""
        width={size}
        height={size}
        // Already a small, purpose-made tile: nothing for the optimiser to do.
        unoptimized
      />
    </span>
  );
}

/** A directory provider's logo, or its initials when there is no artwork for it. */
export function ProviderLogo({ logo, name, size = 44 }: {
  /** From `providerLogo` or `serviceLogo`. */
  logo: InstitutionKey | null;
  name: string;
  size?: number;
}) {
  if (logo) return <LogoTile logo={logo} size={size} />;
  return (
    <span
      aria-hidden="true"
      style={{ ...shape(size), fontSize: Math.round(size * 0.34) }}
      className={`${TILE} bg-accent-bg font-semibold text-accent`}
    >
      {institutionInitials(name)}
    </span>
  );
}

/** A wallet's logo, or a plain icon when its provider has none (cash, an unnamed bank). */
export function WalletLogo({ provider, name, size = 40 }: { provider: string; name: string; size?: number }) {
  const logo = walletLogo(provider, name);
  if (logo) return <LogoTile logo={logo} size={size} />;
  const Icon = provider.includes("momo") || provider.includes("money") ? PhoneIcon : provider === "bank" ? BankIcon : WalletIcon;
  return (
    <span aria-hidden="true" style={shape(size)} className={`${TILE} bg-accent-bg text-accent`}>
      <Icon className="h-1/2 w-1/2" />
    </span>
  );
}

function BankIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M3 9.5 12 4l9 5.5z" />
      <path d="M5.5 12.5v5M10 12.5v5M14 12.5v5M18.5 12.5v5M3.5 20.5h17" />
    </svg>
  );
}
