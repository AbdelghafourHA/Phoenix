import { Request, Response } from "express";
import mongoose, { Types } from "mongoose";
import { AuthRequest } from "../middlewares/authMiddleware";
import { AppError, sendError } from "../middlewares/errorHandler";
import { isValidObjectId } from "../middlewares/validateObjectId";
import Order from "../models/Order";
import Product from "../models/Product";
import User from "../models/User";
import { generateOrderNumber, ORDER_NUMBER_REGEX } from "../utils/orderNumber";
import {
  ORDER_STATUSES,
  type OrderActor,
  type OrderStatus,
  canActorTransition,
  isOrderStatus,
} from "../utils/orderStatus";
import { restoreStock, syncProductStatuses } from "../utils/orderStock";
import { revalidateProducts } from "../utils/revalidate";
import { getUnitPrice } from "../utils/pricing";
import { runSafely } from "../utils/notify";
import {
  notifyOrderPlaced,
  notifyOrderStatusChange,
  readLocale,
  type ChangedGroup,
} from "../utils/orderNotifications";
import { computeDeliveryFee, loadDeliveryQuote } from "../utils/deliveryQuote";
import { getCommune, getWilaya } from "../utils/wilayas";
import { MAX_LINE_QUANTITY } from "../validators/orderValidator";
import { createHash } from "crypto";

const currentUser = (req: Request) => (req as AuthRequest).user!;

// Cash on delivery has no payment to stop a fake order, and every order holds
// stock. So: the email must be confirmed, and a customer can only have this
// many orders waiting for a seller's confirmation at the same time.
const MAX_WAITING_ORDERS = 5;
const EMAIL_NOT_CONFIRMED_MESSAGE =
  "Please confirm your email address before placing an order";
const TOO_MANY_WAITING_MESSAGE =
  "You have too many orders waiting for confirmation. Please wait for the sellers to confirm them, or cancel one";

const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

type OrderLine = {
  productId: string;
  sku: string;
  quantity: number;
  expectedUnitPrice: number;
};

type OrderIssue = {
  productId: string;
  sku: string;
  reason:
    | "removed"
    | "out_of_stock"
    | "insufficient_stock"
    | "price_changed"
    // the seller does not deliver to this commune (or has no office delivery)
    | "not_deliverable";
  available?: number;
  currentUnitPrice?: number;
};

class OrderIssuesError extends AppError {
  issues: OrderIssue[];

  constructor(issues: OrderIssue[]) {
    super("Some items are no longer available", 409);
    this.name = "OrderIssuesError";
    this.issues = issues;
  }
}

const mergeLines = (items: OrderLine[]): OrderLine[] => {
  const lines = new Map<string, OrderLine>();

  for (const item of items) {
    const key = `${item.productId}:${item.sku}`;
    const existing = lines.get(key);

    if (existing) {
      if (existing.expectedUnitPrice !== item.expectedUnitPrice) {
        throw new AppError(
          "Conflicting prices for the same checkout item",
          400
        );
      }

      existing.quantity += item.quantity;
    } else {
      lines.set(key, { ...item });
    }
  }

  return [...lines.values()];
};

const getOverallStatus = (groups: { status: OrderStatus }[]): OrderStatus => {
  if (groups.every((group) => group.status === "cancelled")) {
    return "cancelled";
  }

  const active = groups.filter((group) => group.status !== "cancelled");

  if (active.every((group) => group.status === "delivered")) {
    return "delivered";
  }

  // The parent is ONE combined shipment.
  // Every active seller group must reach the same stage.
  if (
    active.every((group) => ["shipped", "delivered"].includes(group.status))
  ) {
    return "shipped";
  }

  if (
    active.every((group) =>
      ["confirmed", "shipped", "delivered"].includes(group.status)
    )
  ) {
    return "confirmed";
  }

  return "pending";
};

const recalculateOrder = (order: any) => {
  const activeGroups = order.sellerGroups.filter(
    (group: any) => group.status !== "cancelled"
  );

  order.subtotal = activeGroups.reduce(
    (sum: number, group: any) => sum + group.subtotal,
    0
  );

  // Orders placed before the platform fee was stored separately have none:
  // their whole delivery fee WAS the platform fee.
  if (
    order.platformDeliveryFee === undefined ||
    order.platformDeliveryFee === null
  ) {
    order.platformDeliveryFee = order.deliveryFee;
  }

  // The platform fee stays while at least one seller of the order is still
  // active. (Only the oldest orders have a seller who delivered himself at his
  // own price: that fee goes away if his part is cancelled.)
  const usesPlatform = activeGroups.some((group: any) => !group.ownDelivery);
  const ownFees = activeGroups.reduce(
    (sum: number, group: any) =>
      sum + (group.ownDelivery ? group.deliveryFee ?? 0 : 0),
    0
  );

  order.deliveryFee = (usesPlatform ? order.platformDeliveryFee : 0) + ownFees;

  order.total = order.subtotal + order.deliveryFee;
};

const getSellerGroup = (order: any, sellerId: string) =>
  order.sellerGroups.find((group: any) => String(group.seller) === sellerId);

// Once a seller's own part is cancelled he no longer needs the customer's
// contact details, so they are not sent to him anymore.
const sellerDelivery = (delivery: any, groupStatus?: OrderStatus) =>
  groupStatus === "cancelled"
    ? { ...delivery, fullName: "—", phone: "—", address: "", note: "" }
    : delivery;

// -----------------------------------------------------------------------------
// POST /orders
// One checkout = one order document = one delivery fee.
// -----------------------------------------------------------------------------

export const createOrder = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const customerId = new Types.ObjectId(currentUser(req).id);
    const { items, delivery, checkoutKey, expectedDeliveryFee } = req.body;

    // The customer's language (for his emails)
    const locale = readLocale(req.headers["x-locale"]);

    const wilaya = getWilaya(delivery.wilayaCode);

    if (!wilaya) {
      throw new AppError("Delivery is not available in this wilaya", 400);
    }

    const commune = getCommune(delivery.wilayaCode, delivery.communeId);

    if (!commune) {
      throw new AppError(
        "The commune does not belong to the selected wilaya",
        400
      );
    }

    const lines = mergeLines(items);

    const fingerprintPayload = {
      items: [...lines]
        .sort((a, b) =>
          `${a.productId}:${a.sku}`.localeCompare(`${b.productId}:${b.sku}`)
        )
        .map(({ productId, sku, quantity, expectedUnitPrice }) => ({
          productId,
          sku,
          quantity,
          expectedUnitPrice,
        })),
      delivery,
      expectedDeliveryFee,
      paymentMethod: "cod",
    };

    const checkoutFingerprint = createHash("sha256")
      .update(JSON.stringify(fingerprintPayload))
      .digest("hex");

    const findIdempotentOrder = () =>
      Order.findOne({
        customer: customerId,
        checkoutKey,
      })
        .select("+checkoutKey +checkoutFingerprint")
        .lean();

    const assertSameCheckout = (existing: any) => {
      if (existing.checkoutFingerprint !== checkoutFingerprint) {
        throw new AppError(
          "This checkout key was already used for different order details.",
          409
        );
      }
    };

    const previousOrder = await findIdempotentOrder();

    if (previousOrder) {
      assertSameCheckout(previousOrder);

      res.status(200).json({
        status: "success",
        message: "Order already created",
        data: {
          orderNumber: previousOrder.orderNumber,
          order: {
            orderNumber: previousOrder.orderNumber,
            total: previousOrder.total,
          },
        },
      });

      return;
    }

    if (lines.some((line) => line.quantity > MAX_LINE_QUANTITY)) {
      throw new AppError(`At most ${MAX_LINE_QUANTITY} units per item`, 400);
    }

    // Both checks come AFTER the "order already created" answer above, so a
    // customer whose first request was lost can always get his order back.
    // Only an explicit false means "not confirmed" (old accounts have no value).
    const buyer = await User.findById(customerId)
      .select("emailVerified")
      .lean();
    if (buyer?.emailVerified === false) {
      throw new AppError(EMAIL_NOT_CONFIRMED_MESSAGE, 403);
    }

    const waitingOrders = await Order.countDocuments({
      customer: customerId,
      "sellerGroups.status": "pending",
    });
    if (waitingOrders >= MAX_WAITING_ORDERS) {
      throw new AppError(TOO_MANY_WAITING_MESSAGE, 429);
    }

    let created: any;
    let replayed = false;

    try {
      created = await mongoose.connection.transaction(async (session) => {
        const committedRetry = await Order.findOne({
          customer: customerId,
          checkoutKey,
        })
          .select("+checkoutKey +checkoutFingerprint")
          .session(session)
          .lean();

        if (committedRetry) {
          assertSameCheckout(committedRetry);
          replayed = true;
          return committedRetry;
        }
        replayed = false;

        // Two checkouts of the same customer at the same moment must not both
        // pass the limit. This write makes them queue (the second transaction
        // is retried by Mongoose), so each one counts AFTER the other committed.
        await User.updateOne(
          { _id: customerId },
          { $set: { updatedAt: new Date() } },
          { session }
        );

        const waitingNow = await Order.countDocuments({
          customer: customerId,
          "sellerGroups.status": "pending",
        }).session(session);
        if (waitingNow >= MAX_WAITING_ORDERS) {
          throw new AppError(TOO_MANY_WAITING_MESSAGE, 429);
        }

        const productIds = [...new Set(lines.map((line) => line.productId))];

        const products = await Product.find({
          _id: { $in: productIds },

          status: { $in: ["active", "out_of_stock"] },
        })
          .select("name nameTranslations images discount sellerId variants")
          .session(session)
          .lean();

        const sellers = await User.find({
          _id: { $in: [...new Set(products.map((p) => String(p.sellerId)))] },
          role: "seller",
          isActive: { $ne: false },
        })
          .select("name")
          .session(session)
          .lean();

        const productById = new Map(
          products.map((product) => [String(product._id), product])
        );

        const sellerById = new Map(
          sellers.map((seller) => [String(seller._id), seller])
        );

        // Can each seller deliver to THIS commune? (the same rules the checkout
        // showed; sellers can change their coverage at any moment, so it is
        // checked again here, inside the transaction)
        const deliveryQuote = await loadDeliveryQuote({
          sellerIds: [...sellerById.keys()],
          wilayaCode: delivery.wilayaCode,
          communeId: delivery.communeId,
          type: delivery.type,
          session,
        });

        if (!deliveryQuote.zone) {
          throw new AppError("Delivery is not available in this wilaya", 400);
        }

        const issues: OrderIssue[] = [];

        const groups = new Map<
          string,
          {
            seller: Types.ObjectId;
            sellerName: string;
            items: any[];
            subtotal: number;
            status: OrderStatus;
            statusHistory: any[];
          }
        >();

        for (const line of lines) {
          const product = productById.get(line.productId);
          const variant = product?.variants.find((v) => v.sku === line.sku);
          const seller = product
            ? sellerById.get(String(product.sellerId))
            : undefined;

          if (!product || !variant || !seller) {
            issues.push({
              productId: line.productId,
              sku: line.sku,
              reason: "removed",
            });
            continue;
          }

          // The seller does not deliver to this commune: nothing else matters
          const sellerQuote = deliveryQuote.sellers.get(String(seller._id));

          if (!sellerQuote || !sellerQuote.ok) {
            issues.push({
              productId: line.productId,
              sku: line.sku,
              reason: "not_deliverable",
            });
            continue;
          }

          if (variant.stock <= 0) {
            issues.push({
              productId: line.productId,
              sku: line.sku,
              reason: "out_of_stock",
              available: 0,
            });
            continue;
          }

          if (variant.stock < line.quantity) {
            issues.push({
              productId: line.productId,
              sku: line.sku,
              reason: "insufficient_stock",
              available: variant.stock,
            });
            continue;
          }

          const unitPrice = getUnitPrice(variant.price, product.discount);

          if (unitPrice !== line.expectedUnitPrice) {
            issues.push({
              productId: line.productId,
              sku: line.sku,
              reason: "price_changed",
              currentUnitPrice: unitPrice,
            });

            continue;
          }

          const sellerId = String(seller._id);

          const group = groups.get(sellerId) ?? {
            seller: seller._id,
            sellerName: seller.name,
            items: [],
            subtotal: 0,
            status: "pending" as const,
            statusHistory: [
              {
                status: "pending" as const,
                at: new Date(),
                by: "customer" as const,
              },
            ],
          };

          const lineTotal = unitPrice * line.quantity;

          group.items.push({
            product: product._id,
            sku: variant.sku,
            name: product.name,
            nameFr: product.nameTranslations?.fr ?? "",
            nameEn: product.nameTranslations?.en ?? "",
            image: variant.images?.[0] ?? product.images[0] ?? null,
            attributes: variant.attributes,
            originalPrice: variant.price,
            unitPrice,
            quantity: line.quantity,
            lineTotal,
          });

          group.subtotal += lineTotal;
          groups.set(sellerId, group);
        }

        if (issues.length) throw new OrderIssuesError(issues);

        // ONE delivery fee for the whole order, set by the super admin: it
        // depends on the commune and the delivery type, not on the sellers
        const deliveryFee = computeDeliveryFee(deliveryQuote, delivery.type, [
          ...groups.keys(),
        ]);

        if (deliveryFee !== expectedDeliveryFee) {
          throw new AppError(
            "Delivery fee changed. Please review your checkout total.",
            409
          );
        }

        for (const line of lines) {
          const result = await Product.updateOne(
            {
              _id: line.productId,
              variants: {
                $elemMatch: {
                  sku: line.sku,
                  stock: { $gte: line.quantity },
                },
              },
            },
            { $inc: { "variants.$.stock": -line.quantity } },
            { session }
          );

          if (result.modifiedCount !== 1) {
            throw new OrderIssuesError([
              {
                productId: line.productId,
                sku: line.sku,
                reason: "insufficient_stock",
              },
            ]);
          }
        }

        await syncProductStatuses(productIds, session);

        const subtotal = [...groups.values()].reduce(
          (sum, group) => sum + group.subtotal,
          0
        );

        const order = await Order.create(
          [
            {
              orderNumber: generateOrderNumber(),
              customer: customerId,
              sellerGroups: [...groups.values()],
              delivery: {
                fullName: delivery.fullName,
                phone: delivery.phone,
                wilayaCode: wilaya.wilayaCode,
                wilayaNameFr: wilaya.nameFr,
                wilayaNameAr: wilaya.nameAr,
                communeId: commune.id,
                communeNameFr: commune.nameFr,
                communeNameAr: commune.nameAr,
                type: delivery.type,
                address: delivery.address,
                note: delivery.note,
              },
              paymentMethod: "cod",
              paymentStatus: "pending",
              locale,
              checkoutKey,
              checkoutFingerprint,
              subtotal,
              deliveryFee,
              platformDeliveryFee: deliveryFee,
              total: subtotal + deliveryFee,
            },
          ],
          { session }
        );

        return order[0].toObject();
      });
    } catch (error: any) {
      // Concurrent retries can both pass the initial lookup.
      // MongoDB's unique index prevents the second order.
      if (error?.code === 11000) {
        const existing = await findIdempotentOrder();

        if (!existing) throw error;

        assertSameCheckout(existing);
        created = existing;
        replayed = true;
      } else {
        throw error;
      }
    }

    // Notifications (bell + emails) run AFTER the answer, so the customer never
    // waits for them. Not for a replay: the first request already sent them.
    if (!replayed) {
      runSafely("order placed", () => notifyOrderPlaced(created));
      // Stock changed (and a product may now be sold out): refresh its page
      revalidateProducts(
        (created.sellerGroups as any[]).flatMap((group) =>
          (group.items as any[]).map((item) => item.product)
        )
      );
    }

    res.status(replayed ? 200 : 201).json({
      status: "success",
      message: "Order placed successfully",
      data: {
        orderNumber: created.orderNumber,
        order: {
          _id: created._id,
          orderNumber: created.orderNumber,
          subtotal: created.subtotal,
          deliveryFee: created.deliveryFee,
          total: created.total,
          paymentMethod: created.paymentMethod,
          paymentStatus: created.paymentStatus ?? "pending",
          createdAt: created.createdAt,
        },
      },
    });
  } catch (error) {
    if (error instanceof OrderIssuesError) {
      res.status(409).json({
        status: "error",
        message: error.message,
        issues: error.issues,
      });
      return;
    }

    sendError(res, error);
  }
};

// -----------------------------------------------------------------------------
// Customer: one row per checkout
// -----------------------------------------------------------------------------

export const getMyOrders = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const customerId = new Types.ObjectId(currentUser(req).id);
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const limit = Math.min(
      50,
      Math.max(1, Math.floor(Number(req.query.limit)) || 10)
    );

    const filter = { customer: customerId };

    const [orders, total] = await Promise.all([
      Order.find(filter)
        .select("-customer")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Order.countDocuments(filter),
    ]);

    const totalPages = Math.ceil(total / limit);

    res.status(200).json({
      status: "success",
      results: orders.length,
      pagination: {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      data: {
        orders: orders.map((order: any) => ({
          ...order,
          status: getOverallStatus(order.sellerGroups),
          sellerGroups: order.sellerGroups.map((group: any) => ({
            sellerName: group.sellerName,
            status: group.status,
            subtotal: group.subtotal,
            itemsCount: group.items.reduce(
              (sum: number, item: any) => sum + item.quantity,
              0
            ),
            image: group.items[0]?.image ?? null,
          })),
        })),
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// -----------------------------------------------------------------------------
// GET /orders/my/:orderNumber
// -----------------------------------------------------------------------------

export const getMyOrder = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const customerId = new Types.ObjectId(currentUser(req).id);
    const orderNumber = String(req.params.orderNumber).toUpperCase();

    if (!ORDER_NUMBER_REGEX.test(orderNumber)) {
      throw new AppError("Invalid order number", 400);
    }

    const order = await Order.findOne({
      customer: customerId,
      orderNumber,
    })
      .select("-customer")
      .lean();

    if (!order) throw new AppError("Order not found", 404);

    res.status(200).json({
      status: "success",
      data: {
        order: {
          ...order,
          status: getOverallStatus(order.sellerGroups),
        },
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// -----------------------------------------------------------------------------
// GET /orders/checkout/:checkoutKey
// -----------------------------------------------------------------------------

export const getCheckoutByKey = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const customerId = new Types.ObjectId(currentUser(req).id);

    const checkoutKey = String(req.params.checkoutKey);

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        checkoutKey
      )
    ) {
      throw new AppError("Invalid checkout key", 400);
    }

    const order = await Order.findOne({
      customer: customerId,
      checkoutKey,
    })
      .select(
        "orderNumber total sellerGroups.items.product sellerGroups.items.sku sellerGroups.items.quantity"
      )
      .lean();

    res.set("Cache-Control", "no-store");

    res.status(200).json({
      status: "success",
      data: {
        order: order
          ? {
              orderNumber: order.orderNumber,
              total: order.total,
              items: order.sellerGroups.flatMap((group: any) =>
                group.items.map((item: any) => ({
                  productId: String(item.product),
                  sku: item.sku,
                  quantity: item.quantity,
                }))
              ),
            }
          : null,
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// -----------------------------------------------------------------------------
// PATCH /orders/:id/status
//
// Customer: cancel the entire checkout only while every seller group is pending.
// Seller: update or cancel only their own group.
// Super-admin: update or cancel a selected seller group.
// -----------------------------------------------------------------------------

export const updateOrderStatus = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const user = currentUser(req);
    const actor = user.role as OrderActor;
    const { id } = req.params;
    const next = req.body.status as OrderStatus;
    const sellerGroupId = req.body.sellerGroupId as string | undefined;

    // Which seller groups really changed (for the notifications)
    const changedGroups: ChangedGroup[] = [];

    const updated = await mongoose.connection.transaction(async (session) => {
      // A transaction can run again after a temporary error: start from zero
      changedGroups.length = 0;

      const order = await Order.findById(id).session(session);

      if (!order) throw new AppError("Order not found", 404);

      if (actor === "customer") {
        if (String(order.customer) !== user.id) {
          throw new AppError("Order not found", 404);
        }

        if (next !== "cancelled") {
          throw new AppError("Customers can only cancel orders", 400);
        }

        // A part a seller already cancelled is finished and has its stock
        // back, so only the parts still alive decide whether the customer
        // can cancel.
        const liveGroups = (order.sellerGroups as any[]).filter(
          (group) => group.status !== "cancelled"
        );

        if (
          liveGroups.length === 0 ||
          liveGroups.some((group) => group.status !== "pending")
        ) {
          throw new AppError(
            "This order can no longer be cancelled by the customer",
            400
          );
        }

        for (const group of liveGroups) {
          await restoreStock(group.items, session);

          group.status = "cancelled";
          group.statusHistory.push({
            status: "cancelled",
            at: new Date(),
            by: "customer",
          });

          changedGroups.push({
            seller: String(group.seller),
            sellerName: group.sellerName,
            status: "cancelled",
          });
        }
      } else {
        if (!sellerGroupId || !isValidObjectId(sellerGroupId)) {
          throw new AppError("A valid sellerGroupId is required", 400);
        }

        const group = (order.sellerGroups as any).id(sellerGroupId);

        if (!group) throw new AppError("Seller group not found", 404);

        if (actor === "seller" && String(group.seller) !== user.id) {
          throw new AppError("Seller group not found", 404);
        }

        if (!canActorTransition(actor, group.status, next)) {
          throw new AppError(
            `This group cannot be changed from "${group.status}" to "${next}"`,
            400
          );
        }

        const previousStatus = group.status;
        group.status = next;
        group.statusHistory.push({
          status: next,
          at: new Date(),
          by: actor,
        });

        if (next === "cancelled" && previousStatus !== "cancelled") {
          await restoreStock(group.items, session);
        }

        changedGroups.push({
          seller: String(group.seller),
          sellerName: group.sellerName,
          status: next,
        });
      }

      recalculateOrder(order);
      await order.save({ session });

      return order.toObject();
    });

    runSafely("order status", () =>
      notifyOrderStatusChange({
        order: updated,
        actor,
        changed: changedGroups,
      })
    );

    // A cancelled order puts its stock back: refresh those product pages
    if (changedGroups.some((group) => group.status === "cancelled")) {
      revalidateProducts(
        (updated.sellerGroups as any[])
          .filter((group) => group.status === "cancelled")
          .flatMap((group) =>
            (group.items as any[]).map((item) => item.product)
          )
      );
    }

    // Seller receives only their own group and the delivery details needed
    // to fulfil that group's part of the combined shipment.
    if (actor === "seller") {
      const ownGroup = getSellerGroup(updated, user.id);

      res.status(200).json({
        status: "success",
        message: "Order updated successfully",
        data: {
          order: {
            _id: updated._id,
            orderNumber: updated.orderNumber,
            delivery: sellerDelivery(updated.delivery, ownGroup?.status),
            sellerGroup: ownGroup,
          },
        },
      });
      return;
    }

    res.status(200).json({
      status: "success",
      message: "Order updated successfully",
      data: {
        order: {
          ...updated,
          status: getOverallStatus(updated.sellerGroups),
        },
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// -----------------------------------------------------------------------------
// PATCH /orders/:id/payment-collected
// -----------------------------------------------------------------------------

export const markOrderPaymentCollected = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const user = currentUser(req);

    const updated = await mongoose.connection.transaction(async (session) => {
      const order = await Order.findById(req.params.id).session(session);

      if (!order) {
        throw new AppError("Order not found", 404);
      }

      if (order.paymentMethod !== "cod") {
        throw new AppError("Invalid COD payment", 400);
      }

      if (getOverallStatus(order.sellerGroups) !== "delivered") {
        throw new AppError("Payment can only be collected after delivery", 400);
      }

      if (order.paymentStatus === "paid") {
        return order.toObject();
      }

      order.paymentStatus = "paid";
      order.paymentCollectedAt = new Date();
      order.paymentCollectedBy = new Types.ObjectId(user.id);

      await order.save({ session });

      return order.toObject();
    });

    res.status(200).json({
      status: "success",
      message: "Payment collected successfully",
      data: { order: updated },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// -----------------------------------------------------------------------------
// Seller and super-admin dashboards
// -----------------------------------------------------------------------------

const listOrders =
  (scope: "seller" | "admin") =>
  async (req: Request, res: Response): Promise<void> => {
    try {
      const user = currentUser(req);
      const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
      const limit = Math.min(
        50,
        Math.max(1, Math.floor(Number(req.query.limit)) || 20)
      );

      const base: Record<string, any> = {};

      if (scope === "seller") {
        base["sellerGroups.seller"] = new Types.ObjectId(user.id);
      } else if (req.query.sellerId) {
        if (!isValidObjectId(req.query.sellerId)) {
          throw new AppError("Invalid sellerId", 400);
        }
        base["sellerGroups.seller"] = new Types.ObjectId(
          String(req.query.sellerId)
        );
      }

      if (req.query.wilaya) {
        const code = Number(req.query.wilaya);
        if (!Number.isInteger(code)) {
          throw new AppError("Invalid wilaya", 400);
        }
        base["delivery.wilayaCode"] = code;
      }

      const dates: Record<string, Date> = {};

      if (req.query.from) {
        const from = new Date(String(req.query.from));
        if (Number.isNaN(from.getTime())) {
          throw new AppError("Invalid from date", 400);
        }
        dates.$gte = from;
      }

      if (req.query.to) {
        const to = new Date(String(req.query.to));
        if (Number.isNaN(to.getTime())) {
          throw new AppError("Invalid to date", 400);
        }
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to))) {
          to.setUTCHours(23, 59, 59, 999);
        }
        dates.$lte = to;
      }

      if (dates.$gte || dates.$lte) base.createdAt = dates;

      const search =
        typeof req.query.search === "string"
          ? req.query.search.trim().slice(0, 100)
          : "";

      if (search) {
        const safe = escapeRegex(search);
        const digits = escapeRegex(search.replace(/[\s.\-]/g, ""));

        base.$or = [
          { orderNumber: { $regex: `^${safe}`, $options: "i" } },
          { "delivery.fullName": { $regex: safe, $options: "i" } },
          ...(scope === "admin"
            ? [{ "sellerGroups.sellerName": { $regex: safe, $options: "i" } }]
            : []),
          ...(digits ? [{ "delivery.phone": { $regex: digits } }] : []),
        ];
      }

      const statusQuery =
        typeof req.query.status === "string" ? req.query.status : "";

      if (statusQuery && statusQuery !== "all" && !isOrderStatus(statusQuery)) {
        throw new AppError("Invalid status", 400);
      }

      // The status must belong to the SAME group as the seller,
      // not to any other seller's group in the order.
      const sellerFilter =
        scope === "seller"
          ? new Types.ObjectId(user.id)
          : req.query.sellerId
          ? new Types.ObjectId(String(req.query.sellerId))
          : null;

      const statusMatch: Record<string, any> =
        statusQuery && statusQuery !== "all"
          ? sellerFilter
            ? {
                sellerGroups: {
                  $elemMatch: {
                    seller: sellerFilter,
                    status: statusQuery as OrderStatus,
                  },
                },
              }
            : { "sellerGroups.status": statusQuery as OrderStatus }
          : {};

      const match: Record<string, any> = {
        ...base,
        ...statusMatch,
      };

      const [orders, total, counts] = await Promise.all([
        Order.aggregate([
          { $match: match },
          { $sort: { createdAt: -1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          {
            $addFields: {
              // Seller view only: how many OTHER sellers still have a live part
              // in this order. All fields of one $addFields read the original
              // document, so this is counted before the groups are filtered.
              // A count only: other sellers' names and items are never sent.
              ...(scope === "seller"
                ? {
                    otherSellersCount: {
                      $size: {
                        $filter: {
                          input: "$sellerGroups",
                          as: "other",
                          cond: {
                            $and: [
                              {
                                $ne: [
                                  "$$other.seller",
                                  new Types.ObjectId(user.id),
                                ],
                              },
                              { $ne: ["$$other.status", "cancelled"] },
                            ],
                          },
                        },
                      },
                    },
                  }
                : {}),
              sellerGroups: {
                $filter: {
                  input: "$sellerGroups",
                  as: "group",
                  cond:
                    scope === "seller"
                      ? {
                          $eq: ["$$group.seller", new Types.ObjectId(user.id)],
                        }
                      : req.query.sellerId
                      ? {
                          $eq: [
                            "$$group.seller",
                            new Types.ObjectId(String(req.query.sellerId)),
                          ],
                        }
                      : { $literal: true },
                },
              },
            },
          },

          ...(scope === "seller"
            ? [
                {
                  // Sellers must never receive parent checkout totals.
                  $project: {
                    customer: 0,
                    subtotal: 0,
                    deliveryFee: 0,
                    platformDeliveryFee: 0,
                    total: 0,
                    checkoutKey: 0,
                    checkoutFingerprint: 0,
                    paymentStatus: 0,
                    paymentCollectedAt: 0,
                    paymentCollectedBy: 0,
                  },
                },
              ]
            : [
                // Get the customer details for the admin dashboard.
                {
                  $lookup: {
                    from: "users",
                    localField: "customer",
                    foreignField: "_id",
                    as: "customerInfo",
                  },
                },
                {
                  $unwind: {
                    path: "$customerInfo",
                    preserveNullAndEmptyArrays: true,
                  },
                },
                {
                  $project: {
                    "customerInfo.password": 0,
                  },
                },
                {
                  $project: {
                    checkoutKey: 0,
                    checkoutFingerprint: 0,
                  },
                },
                // Get the admin who collected the COD payment.
                {
                  $lookup: {
                    from: "users",
                    localField: "paymentCollectedBy",
                    foreignField: "_id",
                    as: "paymentCollectedByInfo",
                  },
                },
                {
                  $unwind: {
                    path: "$paymentCollectedByInfo",
                    preserveNullAndEmptyArrays: true,
                  },
                },
                {
                  $set: {
                    paymentCollectedBy: {
                      $cond: [
                        { $ifNull: ["$paymentCollectedByInfo._id", false] },
                        {
                          _id: "$paymentCollectedByInfo._id",
                          name: "$paymentCollectedByInfo.name",
                          email: "$paymentCollectedByInfo.email",
                        },
                        "$paymentCollectedBy",
                      ],
                    },
                  },
                },
                {
                  $project: {
                    paymentCollectedByInfo: 0,
                  },
                },
              ]),
        ]),
        Order.countDocuments(match),
        Order.aggregate([
          { $match: base },
          { $unwind: "$sellerGroups" },
          ...(scope === "seller"
            ? [
                {
                  $match: {
                    "sellerGroups.seller": new Types.ObjectId(user.id),
                  },
                },
              ]
            : req.query.sellerId
            ? [
                {
                  $match: {
                    "sellerGroups.seller": new Types.ObjectId(
                      String(req.query.sellerId)
                    ),
                  },
                },
              ]
            : []),
          // An order counts once per status, like the list filter does
          {
            $group: {
              _id: { status: "$sellerGroups.status", order: "$_id" },
            },
          },
          {
            $group: {
              _id: "$_id.status",
              count: { $sum: 1 },
            },
          },
        ]),
      ]);

      const statusCounts = Object.fromEntries(
        ORDER_STATUSES.map((status) => [status, 0])
      ) as Record<OrderStatus, number>;

      for (const row of counts) {
        if (isOrderStatus(row._id)) {
          statusCounts[row._id as OrderStatus] = row.count;
        }
      }

      const totalPages = Math.ceil(total / limit);

      const visibleOrders =
        scope === "seller"
          ? orders.map((order: any) => ({
              ...order,
              delivery: sellerDelivery(
                order.delivery,
                order.sellerGroups?.[0]?.status
              ),
            }))
          : orders;

      res.status(200).json({
        status: "success",
        results: orders.length,
        pagination: {
          total,
          page,
          limit,
          totalPages,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1,
        },
        data: { orders: visibleOrders, statusCounts },
      });
    } catch (error) {
      sendError(res, error);
    }
  };

export const getSellerOrders = listOrders("seller");
export const getAdminOrders = listOrders("admin");

// -----------------------------------------------------------------------------
// GET /orders/pending-count
// -----------------------------------------------------------------------------

export const getPendingOrdersCount = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const user = currentUser(req);

    const pipeline: any[] = [{ $unwind: "$sellerGroups" }];

    if (user.role === "seller") {
      pipeline.push({
        $match: {
          "sellerGroups.seller": new Types.ObjectId(user.id),
          "sellerGroups.status": "pending",
        },
      });
    } else {
      pipeline.push({
        $match: { "sellerGroups.status": "pending" },
      });
    }

    pipeline.push({ $count: "pending" });

    const result = await Order.aggregate(pipeline);
    const pending = result[0]?.pending ?? 0;

    res.set("Cache-Control", "no-store");
    res.status(200).json({
      status: "success",
      data: { pending },
    });
  } catch (error) {
    sendError(res, error);
  }
};
