// The life of an order, and who may move it forward.
// ONE place: the controller and (later) the dashboards read these same rules.

export const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "shipped",
  "delivered",
  "cancelled",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

// Who is changing the order
export type OrderActor = "customer" | "seller" | "super-admin";

// delivered and cancelled are final.
// A SHIPPED order can still be cancelled: with cash on delivery the customer
// may refuse the package, and the stock goes back with it.
export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["shipped", "cancelled"],
  shipped: ["delivered", "cancelled"],
  delivered: [],
  cancelled: [],
};

export const isOrderStatus = (value: unknown): value is OrderStatus =>
  typeof value === "string" &&
  (ORDER_STATUSES as readonly string[]).includes(value);

export const canTransition = (from: OrderStatus, to: OrderStatus): boolean =>
  ORDER_TRANSITIONS[from].includes(to);

// A customer can only cancel an order that is still pending.
// A seller (his own orders) and the admin (any order) follow the normal flow.
export const canActorTransition = (
  actor: OrderActor,
  from: OrderStatus,
  to: OrderStatus
): boolean => {
  if (!canTransition(from, to)) return false;
  if (actor === "customer") return from === "pending" && to === "cancelled";
  return true;
};
