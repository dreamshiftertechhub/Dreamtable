import { createServerFn } from "@tanstack/react-start";
import { auth } from "@/lib/auth/server";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql, type Sql } from "@/lib/db";
import type { Order, Reservation, ReservationStatus } from "@/data/types";

export type HouseRole = "owner" | "kitchen" | "host" | "floor";

export type Seat = {
  userId: string;
  email: string;
  name: string;
  role: HouseRole;
};

export type PassCall = {
  menuItemId: string;
  note: string;
  calledAt: string;
};

const ROLES: HouseRole[] = ["owner", "kitchen", "host", "floor"];

async function identity(sql: Sql, userId: string) {
  const rows = await sql<{ id: string; email: string; name: string }>`
    select id, email, name from "user" where id = ${userId} limit 1
  `;
  return rows[0] ?? null;
}

async function seatOf(sql: Sql, userId: string): Promise<Seat | null> {
  const rows = await sql<{ user_id: string; email: string; name: string; role: string }>`
    select user_id, email, name, role from house_members where user_id = ${userId} limit 1
  `;
  const row = rows[0];
  if (!row || !ROLES.includes(row.role as HouseRole)) return null;
  return { userId: row.user_id, email: row.email, name: row.name, role: row.role as HouseRole };
}

export const getMySeat = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Seat | null> => {
    const sql = await getSql();
    return seatOf(sql, context.userId);
  });

export const claimHouse = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const existing = await seatOf(sql, context.userId);
    if (existing) return { ok: true as const, seat: existing };
    const owners = await sql<{ n: number }>`select count(*)::int as n from house_members where role = 'owner'`;
    if ((owners[0]?.n ?? 0) > 0) {
      return { ok: false as const, error: "This house already has an owner. Ask them for a staff login." };
    }
    const who = await identity(sql, context.userId);
    if (!who) return { ok: false as const, error: "Sign in again, then take the keys." };
    await sql`
      insert into house_members (user_id, email, name, role)
      values (${who.id}, ${who.email}, ${who.name}, 'owner')
    `;
    return {
      ok: true as const,
      seat: { userId: who.id, email: who.email, name: who.name, role: "owner" as const },
    };
  });

export const listStaff = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const me = await seatOf(sql, context.userId);
    if (me?.role !== "owner") return { ok: false as const, error: "Only the owner sees the staff list.", staff: [] as Seat[] };
    const rows = await sql<{ user_id: string; email: string; name: string; role: string }>`
      select user_id, email, name, role from house_members order by created_at asc
    `;
    const staff: Seat[] = rows
      .filter((r) => ROLES.includes(r.role as HouseRole))
      .map((r) => ({ userId: r.user_id, email: r.email, name: r.name, role: r.role as HouseRole }));
    return { ok: true as const, staff };
  });

export const addStaff = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { name: string; email: string; password: string; role: HouseRole }) => data)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await seatOf(sql, context.userId);
    if (me?.role !== "owner") return { ok: false as const, error: "Only the owner can add staff." };
    const role = data.role;
    if (role !== "kitchen" && role !== "host" && role !== "floor") {
      return { ok: false as const, error: "Pick kitchen, host, or floor." };
    }
    const email = data.email.trim().toLowerCase();
    const name = data.name.trim();
    if (!name || !email.includes("@") || data.password.length < 8) {
      return { ok: false as const, error: "Name, a real email, and a password of 8+ characters." };
    }
    try {
      const created = await auth.api.signUpEmail({
        body: { email, password: data.password, name },
      });
      const id = created?.user?.id;
      if (!id) return { ok: false as const, error: "That account was not created." };
      await sql`
        insert into house_members (user_id, email, name, role)
        values (${id}, ${email}, ${name}, ${role})
      `;
      return { ok: true as const };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not add them.";
      return { ok: false as const, error: message };
    }
  });

export const removeStaff = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { userId: string }) => data)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await seatOf(sql, context.userId);
    if (me?.role !== "owner") return { ok: false as const, error: "Only the owner can remove staff." };
    if (data.userId === context.userId) return { ok: false as const, error: "You can't remove yourself." };
    await sql`delete from house_members where user_id = ${data.userId} and role <> 'owner'`;
    return { ok: true as const };
  });

export const resetKitchen = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async () => {
    const sql = await getSql();
    await sql`delete from house_members`;
    return { ok: true as const };
  });

export const fileKitchenOrder = createServerFn({ method: "POST" })
  .validator((data: { order: Order }) => data)
  .handler(async ({ data }) => {
    const order = data.order;
    if (!order?.id || !order.customer?.name || !Array.isArray(order.items) || order.items.length === 0) {
      return { ok: false as const, error: "That order is incomplete." };
    }
    const sql = await getSql();
    await sql`
      insert into house_orders (id, user_id, payload, status)
      values (${order.id}, ${"guest"}, ${JSON.stringify(order)}, ${order.status})
      on conflict (id) do update set payload = excluded.payload, status = excluded.status
    `;
    return { ok: true as const };
  });

export const saveHouseOrder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { order: Order }) => data)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const order = data.order;
    await sql`
      insert into house_orders (id, user_id, payload, status)
      values (${order.id}, ${context.userId}, ${JSON.stringify(order)}, ${order.status})
      on conflict (id) do update set payload = excluded.payload, status = excluded.status
    `;
    return { ok: true as const };
  });

export const getKitchenOrder = createServerFn({ method: "POST" })
  .validator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    const sql = await getSql();
    const rows = await sql<{ payload: string }>`
      select payload from house_orders where lower(id) = lower(${data.id}) limit 1
    `;
    if (!rows[0]) return null;
    return JSON.parse(rows[0].payload) as Order;
  });

export const listMyOrders = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const rows = await sql<{ payload: string }>`
      select payload from house_orders where user_id = ${context.userId} order by created_at desc
    `;
    return rows.map((r) => JSON.parse(r.payload) as Order);
  });

export const listHouseOrders = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const me = await seatOf(sql, context.userId);
    if (!me) return [] as Order[];
    const rows = await sql<{ payload: string }>`
      select payload from house_orders order by created_at desc limit 80
    `;
    return rows.map((r) => JSON.parse(r.payload) as Order);
  });

export const setHouseOrderStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { id: string; status: string }) => data)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await seatOf(sql, context.userId);
    if (!me) return { ok: false as const };
    const rows = await sql<{ payload: string }>`select payload from house_orders where id = ${data.id} limit 1`;
    const row = rows[0];
    if (!row) return { ok: false as const };
    const order = JSON.parse(row.payload) as Order;
    order.status = data.status as Order["status"];
    await sql`
      update house_orders set status = ${data.status}, payload = ${JSON.stringify(order)} where id = ${data.id}
    `;
    return { ok: true as const };
  });

export const listPassCalls = createServerFn({ method: "GET" }).handler(async (): Promise<PassCall[]> => {
  const sql = await getSql();
  const rows = await sql<{ menu_item_id: string; note: string; called_at: string }>`
    select menu_item_id, note, called_at from pass_calls order by called_at desc
  `;
  return rows.map((r) => ({ menuItemId: r.menu_item_id, note: r.note, calledAt: String(r.called_at) }));
});

export const setPassCall = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { menuItemId: string; note: string; on: boolean }) => data)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await seatOf(sql, context.userId);
    if (!me) return { ok: false as const, error: "The pass is for the house." };
    if (!data.on) {
      await sql`delete from pass_calls where menu_item_id = ${data.menuItemId}`;
      return { ok: true as const };
    }
    const note = data.note.trim().slice(0, 80);
    await sql`
      insert into pass_calls (menu_item_id, note)
      values (${data.menuItemId}, ${note})
      on conflict (menu_item_id) do update set note = excluded.note, called_at = now()
    `;
    return { ok: true as const };
  });

const OCCASIONS = new Set(["dinner", "birthday", "date-night", "business", "celebration"]);
const RESERVATION_STATUSES = new Set<ReservationStatus>(["pending", "confirmed", "cancelled", "completed"]);

function publicId(prefix: string) {
  return `${prefix}${Date.now().toString().slice(-6)}`;
}

function asBool(value: unknown) {
  return value === true || value === "true" || value === "t" || value === 1 || value === "1";
}

export type MenuOffer = { id: string; available: boolean; price: number | null };

export const listMenuOffers = createServerFn({ method: "GET" }).handler(async (): Promise<MenuOffer[]> => {
  const sql = await getSql();
  const rows = await sql<{ menu_item_id: string; available: unknown; price: unknown }>`
    select menu_item_id, available, price from house_availability
  `;
  return rows.map((row) => ({
    id: row.menu_item_id,
    available: asBool(row.available),
    price: row.price == null || row.price === "" ? null : Number(row.price),
  }));
});

export const setMenuOffer = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { id: string; available: boolean; price: number }) => data)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await seatOf(sql, context.userId);
    if (!me) return { ok: false as const, error: "Only the house can change the menu." };
    const price = Math.max(0, Math.round(Number(data.price) || 0));
    await sql`
      insert into house_availability (menu_item_id, available, price)
      values (${data.id}, ${data.available}, ${price})
      on conflict (menu_item_id) do update
        set available = excluded.available, price = excluded.price, updated_at = now()
    `;
    return { ok: true as const };
  });

export const fileReservation = createServerFn({ method: "POST" })
  .validator(
    (data: {
      name: string;
      phone: string;
      email: string;
      date: string;
      time: string;
      guests: number;
      occasion: Reservation["occasion"];
      request: string;
    }) => data,
  )
  .handler(async ({ data }) => {
    const name = data.name?.trim() ?? "";
    const phone = data.phone?.trim() ?? "";
    if (!name || !phone || !data.date || !data.time) {
      return { ok: false as const, error: "Name, phone, date, and time are required." };
    }
    const reservation: Reservation = {
      id: publicId("RS"),
      name,
      phone,
      email: (data.email ?? "").trim(),
      date: data.date,
      time: data.time,
      guests: Math.min(20, Math.max(1, Math.round(Number(data.guests) || 1))),
      occasion: OCCASIONS.has(data.occasion) ? data.occasion : "dinner",
      request: (data.request ?? "").trim().slice(0, 400),
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    const sql = await getSql();
    await sql`
      insert into house_reservations (id, payload, status, service_date)
      values (${reservation.id}, ${JSON.stringify(reservation)}, ${reservation.status}, ${reservation.date})
    `;
    return { ok: true as const, reservation };
  });

export const listHouseReservations = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const me = await seatOf(sql, context.userId);
    if (!me) return [] as Reservation[];
    const rows = await sql<{ payload: string }>`
      select payload from house_reservations order by service_date asc, created_at desc limit 120
    `;
    return rows.map((row) => JSON.parse(row.payload) as Reservation);
  });

export const setReservationStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { id: string; status: ReservationStatus }) => data)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await seatOf(sql, context.userId);
    if (!me) return { ok: false as const, error: "Only the house can move a reservation." };
    if (!RESERVATION_STATUSES.has(data.status)) return { ok: false as const, error: "Unknown status." };
    const rows = await sql<{ payload: string }>`select payload from house_reservations where id = ${data.id} limit 1`;
    const row = rows[0];
    if (!row) return { ok: false as const, error: "That reservation is not on the book." };
    const reservation = JSON.parse(row.payload) as Reservation;
    reservation.status = data.status;
    await sql`
      update house_reservations
      set status = ${data.status}, payload = ${JSON.stringify(reservation)}
      where id = ${data.id}
    `;
    return { ok: true as const };
  });

export type DeskNote = {
  id: string;
  kind: "catering" | "contact";
  name: string;
  phone: string;
  email: string;
  detail: string;
  createdAt: string;
};

export const fileDeskNote = createServerFn({ method: "POST" })
  .validator(
    (data: { kind: "catering" | "contact"; name: string; phone: string; email: string; detail: string }) => data,
  )
  .handler(async ({ data }) => {
    const name = data.name?.trim() ?? "";
    const email = data.email?.trim() ?? "";
    if (!name || !email.includes("@")) {
      return { ok: false as const, error: "Name and a real email are required." };
    }
    if (data.kind !== "catering" && data.kind !== "contact") {
      return { ok: false as const, error: "Unknown note." };
    }
    const note: DeskNote = {
      id: publicId(data.kind === "catering" ? "EV" : "MS"),
      kind: data.kind,
      name,
      phone: (data.phone ?? "").trim(),
      email,
      detail: (data.detail ?? "").trim().slice(0, 800),
      createdAt: new Date().toISOString(),
    };
    const sql = await getSql();
    await sql`
      insert into house_notes (id, kind, payload)
      values (${note.id}, ${note.kind}, ${JSON.stringify(note)})
    `;
    return { ok: true as const, note };
  });

export const listDeskNotes = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const me = await seatOf(sql, context.userId);
    if (!me) return [] as DeskNote[];
    const rows = await sql<{ payload: string }>`
      select payload from house_notes order by created_at desc limit 80
    `;
    return rows.map((row) => JSON.parse(row.payload) as DeskNote);
  });

