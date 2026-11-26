import { useEffect, type ReactNode } from "react";
import { Toaster } from "sonner";
import { useMimi } from "@/store/use-mimi";
import { listMenuOffers } from "@/lib/house.functions";
import { CartDrawer } from "./cart-drawer";
import { SearchOverlay } from "./search-overlay";
import { FoodModal } from "@/components/food/food-modal";

export function AppProviders({ children }: { children: ReactNode }) {
  useEffect(() => {
    const result = useMimi.persist.rehydrate();
    void Promise.resolve(result).finally(() => {
      useMimi.getState().flushPendingAdds();
      void listMenuOffers()
        .then((rows) => {
          const update = useMimi.getState().updateMenuItem;
          for (const row of rows) {
            update(row.id, {
              available: row.available,
              ...(row.price != null && !Number.isNaN(row.price) ? { price: row.price } : {}),
            });
          }
        })
        .catch(() => {});
    });
  }, []);

  return (
    <>
      {children}
      <CartDrawer />
      <SearchOverlay />
      <FoodModal />
      <Toaster
        position="top-center"
        toastOptions={{
          className: "!bg-ink !text-cream !border-0 !rounded-none !font-sans !text-sm",
        }}
      />
    </>
  );
}
