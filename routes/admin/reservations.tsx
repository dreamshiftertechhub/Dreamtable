import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { OCCASIONS, type Reservation, type ReservationStatus } from "@/data/types";
import { formatTime, lagosToday } from "@/lib/format";
import { listDeskNotes, listHouseReservations, setReservationStatus, type DeskNote } from "@/lib/house.functions";

export const Route = createFileRoute("/admin/reservations")({ component: AdminReservations });

function AdminReservations() {
  const [rows, setRows] = useState<Reservation[]>([]);
  const [notes, setNotes] = useState<DeskNote[]>([]);
  const today = lagosToday();

  useEffect(() => {
    let live = true;
    void listHouseReservations()
      .then((next) => {
        if (live) setRows(next);
      })
      .catch(() => {});
    void listDeskNotes()
      .then((next) => {
        if (live) setNotes(next);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  function move(id: string, status: ReservationStatus) {
    const previous = rows.find((row) => row.id === id)?.status;
    setRows((list) => list.map((row) => (row.id === id ? { ...row, status } : row)));
    void setReservationStatus({ data: { id, status } }).then((result) => {
      if (result.ok || !previous) return;
      toast(result.error ?? "The book didn't save that.");
      setRows((list) => list.map((row) => (row.id === id ? { ...row, status: previous } : row)));
    });
  }

  const todays = rows.filter((row) => row.date === today);
  const upcoming = rows.filter((row) => row.date > today);
  const earlier = rows.filter((row) => row.date < today);

  return (
    <div>
      <p className="text-[11px] tracking-label text-brand">The book</p>
      <h1 className="mt-2 font-display text-4xl">Reservations</h1>
      <p className="mt-2 max-w-xl text-sm text-muted">
        A request is not a held table until you confirm it. Guests are told the host will call.
      </p>
      <Block title="Today" rows={todays} update={move} />
      <Block title="Upcoming" rows={upcoming} update={move} />
      <Block title="Earlier" rows={earlier} update={move} />

      <section className="mt-14">
        <h2 className="font-display text-2xl">Events and messages</h2>
        {notes.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Nothing from the events desk or the contact form.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {notes.map((note) => (
              <li key={note.id} className="py-4">
                <p className="font-medium">
                  {note.kind === "catering" ? "Event" : "Message"} · {note.name}
                </p>
                <p className="text-sm text-muted">
                  {note.email}
                  {note.phone ? ` · ${note.phone}` : ""} · {formatTime(note.createdAt)} · #{note.id}
                </p>
                <p className="mt-2 text-sm">{note.detail}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Block({
  title,
  rows,
  update,
}: {
  title: string;
  rows: Reservation[];
  update: (id: string, status: ReservationStatus) => void;
}) {
  return (
    <section className="mt-10">
      <h2 className="font-display text-2xl">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted">Quiet book.</p>
      ) : (
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div>
                <p className="font-medium">
                  {row.name} · {row.guests} covers
                </p>
                <p className="text-sm text-muted">
                  {row.date} {row.time} · {OCCASIONS.find((item) => item.id === row.occasion)?.label} · #{row.id}
                </p>
                {row.request && <p className="mt-1 text-sm">{row.request}</p>}
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={row.status === "confirmed" ? "ok" : row.status === "pending" ? "warn" : "outline"}>
                  {row.status}
                </Badge>
                {row.status !== "confirmed" && (
                  <Button size="sm" variant="outline" onClick={() => update(row.id, "confirmed")}>
                    Confirm
                  </Button>
                )}
                {row.status !== "cancelled" && (
                  <Button size="sm" variant="ghost" onClick={() => update(row.id, "cancelled")}>
                    Cancel
                  </Button>
                )}
                {row.status !== "completed" && (
                  <Button size="sm" variant="ghost" onClick={() => update(row.id, "completed")}>
                    Complete
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
