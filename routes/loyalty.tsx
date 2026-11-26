import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { SiteShell } from "@/components/layout/site-shell";
import { Button } from "@/components/ui/button";
import { REWARDS } from "@/data/types";
import { formatDate } from "@/lib/format";
import { useMimi } from "@/store/use-mimi";
import { useUi } from "@/store/use-ui";

export const Route = createFileRoute("/loyalty")({ component: LoyaltyPage });

function LoyaltyPage() {
  const points = useMimi((s) => s.points);
  const history = useMimi((s) => s.loyaltyHistory);
  const redeem = useMimi((s) => s.redeemReward);
  const setCart = useUi((s) => s.setCartOpen);
  const toNext = Math.max(0, 1500 - points);

  return (
    <SiteShell>
      <div className="mx-auto max-w-4xl px-4 pb-16 pt-24 md:pt-32">
        <p className="text-[11px] tracking-label text-navy">Loyalty</p>
        <h1 className="mt-3 font-brand text-5xl tracking-tight text-ink md:text-6xl">Dream Table</h1>
        <p className="mt-2 text-[11px] font-semibold tracking-[0.42em] text-brand">THE CIRCLE</p>
        <p className="mt-8 font-display text-7xl tabular-nums">{points.toLocaleString()}</p>
        <p className="mt-2 max-w-md text-muted">
          {toNext === 0
            ? "A free side is already yours."
            : `You are ${toNext.toLocaleString()} points away from a free side.`}{" "}
          Points come from orders on this device. There is no paid plan and no gift card you can tap into credit.
        </p>

        <h2 className="mt-16 font-display text-3xl">Rewards</h2>
        <ul className="mt-6 divide-y divide-line border-y border-line">
          {REWARDS.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-4 py-5">
              <div>
                <p className="font-medium">{r.label}</p>
                <p className="text-sm text-muted">{r.points.toLocaleString()} points</p>
              </div>
              <Button
                variant="outline"
                disabled={points < r.points}
                onClick={() => {
                  const err = redeem(r.id);
                  if (err) toast(err);
                  else {
                    toast(`${r.label} added.`);
                    if (r.id !== "discount") setCart(true);
                  }
                }}
              >
                Redeem
              </Button>
            </li>
          ))}
        </ul>

        <h2 className="mt-16 font-display text-3xl">History</h2>
        <ul className="mt-6 space-y-3 text-sm">
          {history.map((h) => (
            <li key={h.id} className="flex justify-between border-b border-line py-3">
              <span>
                {h.label}
                <span className="ml-2 text-muted">{formatDate(h.at)}</span>
              </span>
              <span className="tabular-nums">
                {h.points > 0 ? "+" : ""}
                {h.points}
              </span>
            </li>
          ))}
        </ul>
        <Button asChild variant="ghost" className="mt-8">
          <Link to="/account">Back to account</Link>
        </Button>
      </div>
    </SiteShell>
  );
}
