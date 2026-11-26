import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CATEGORY_LABELS, type MenuItem } from "@/data/types";
import { formatNaira } from "@/lib/format";
import { setMenuOffer, setPassCall } from "@/lib/house.functions";
import { useMimi } from "@/store/use-mimi";

export const Route = createFileRoute("/admin/menu")({ component: AdminMenu });

function AdminMenu() {
  const items = useMimi((s) => s.items);
  const update = useMimi((s) => s.updateMenuItem);
  const called = useMimi((s) => s.calledIds ?? []);
  const toggleCall = useMimi((s) => s.toggleCall);
  const [editing, setEditing] = useState<MenuItem | null>(null);

  function saveOffer(item: MenuItem, available: boolean, price: number) {
    update(item.id, { available, price });
    void setMenuOffer({ data: { id: item.id, available, price } }).then((result) => {
      if (!result.ok) {
        toast(result.error ?? "The menu didn't save.");
        update(item.id, { available: item.available, price: item.price });
      }
    });
  }

  return (
    <div>
      <div>
        <p className="text-[11px] tracking-label text-brand">Menu</p>
        <h1 className="mt-2 font-display text-4xl">What we're cooking</h1>
        <p className="mt-2 max-w-xl text-sm text-muted">
          Mark a dish sold out or change its price. That sticks for every guest. New dishes stay off this screen until they have their own photo.
        </p>
      </div>
      <ul className="mt-10 divide-y divide-line border-y border-line">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-4 py-4">
            <img src={item.image} alt="" className="size-16 object-cover" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{item.name}</p>
              <p className="text-sm text-muted">
                {CATEGORY_LABELS[item.category]} · {formatNaira(item.price)}
                {!item.available ? " · Sold out" : ""}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setEditing(item)}>
              Price
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const on = !called.includes(item.id);
                toggleCall(item.id);
                void setPassCall({ data: { menuItemId: item.id, note: "Called from the pass", on } }).then((result) => {
                  if (!result.ok) toast(result.error ?? "The pass didn't hear that.");
                });
              }}
            >
              {called.includes(item.id) ? "Take off the pass" : "Call to the pass"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => saveOffer(item, !item.available, item.price)}>
              {item.available ? "Mark sold out" : "Make available"}
            </Button>
          </li>
        ))}
      </ul>
      <PriceDialog
        key={editing?.id ?? "price"}
        item={editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        onSave={(price) => {
          if (!editing) return;
          saveOffer(editing, editing.available, price);
          setEditing(null);
        }}
      />
    </div>
  );
}

function PriceDialog({
  item,
  onOpenChange,
  onSave,
}: {
  item: MenuItem | null;
  onOpenChange: (open: boolean) => void;
  onSave: (price: number) => void;
}) {
  const [price, setPrice] = useState(item?.price ?? 0);

  return (
    <Dialog open={!!item} onOpenChange={onOpenChange}>
      <DialogContent className="p-6">
        <DialogHeader className="p-0">
          <DialogTitle>{item?.name}</DialogTitle>
          <DialogDescription>This price is what guests pay, on every device.</DialogDescription>
        </DialogHeader>
        <form
          className="mt-6 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            onSave(Math.max(0, Math.round(price)));
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="iprice">Price (₦)</Label>
            <Input id="iprice" type="number" min={0} value={price} onChange={(event) => setPrice(Number(event.target.value))} />
          </div>
          <Button type="submit">Save price</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
