import { Request, Response } from "express";
import { PipelineStage, Types } from "mongoose";
import { AuthRequest } from "../middlewares/authMiddleware";
import { sendError } from "../middlewares/errorHandler";
import Order from "../models/Order";
import Product from "../models/Product";
import User from "../models/User";
import { ORDER_STATUSES, type OrderStatus } from "../utils/orderStatus";
import { LOW_STOCK_THRESHOLD } from "../utils/orderNotifications";
import { TtlCache, registerCache } from "../utils/ttlCache";

// The dashboards refresh by themselves every 2 minutes and every seller opens
// them often: the same heavy aggregations would run again and again. An answer
// is kept 30 seconds (and shared between identical requests in flight).
const analyticsCache = new TtlCache<unknown>(30_000, 500);
registerCache(analyticsCache);

// ---------------------------------------------------------------------------
// What the numbers mean (the same words are used on the screen)
//
// المبيعات   = the products of every order that is NOT cancelled (delivery fees
//              are not counted: they do not belong to the sellers)
// المحصّل    = the part of those sales that was already DELIVERED (cash received)
// الطلبات    = number of orders that are not cancelled
// ---------------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;
// Algeria is UTC+1 all year (no daylight saving): days are cut at midnight there
const ALGIERS_OFFSET_MS = 60 * 60 * 1000;
const ALGIERS_TIMEZONE = "Africa/Algiers";

const PERIODS = [7, 30, 90];
const DEFAULT_PERIOD = 30;

const TOP_LIST_SIZE = 5;
const LOW_STOCK_LIST_SIZE = 8;

const readDays = (value: unknown): number => {
  const days = Number.parseInt(String(value ?? ""), 10);
  return PERIODS.includes(days) ? days : DEFAULT_PERIOD;
};

// The first moment of the period (midnight in Algiers, `days - 1` days ago)
// and the list of the days it covers: "2026-12-07".
const buildPeriod = (days: number) => {
  const todayStart =
    Math.floor((Date.now() + ALGIERS_OFFSET_MS) / DAY_MS) * DAY_MS -
    ALGIERS_OFFSET_MS;
  const from = todayStart - (days - 1) * DAY_MS;

  const keys = Array.from({ length: days }, (_, index) =>
    new Date(from + index * DAY_MS + ALGIERS_OFFSET_MS)
      .toISOString()
      .slice(0, 10)
  );

  return { from: new Date(from), keys };
};

interface StatusRow {
  _id: OrderStatus;
  count: number;
  sales: number;
}

interface DailyRow {
  _id: string;
  sales: number;
  orders: number;
}

// Counts and money for each of the five statuses (zero when there is none)
const summarizeStatuses = (rows: StatusRow[]) => {
  const byStatus = Object.fromEntries(
    ORDER_STATUSES.map((status) => [status, { count: 0, sales: 0 }])
  ) as Record<OrderStatus, { count: number; sales: number }>;

  for (const row of rows) {
    if (byStatus[row._id]) {
      byStatus[row._id] = { count: row.count, sales: row.sales };
    }
  }

  let sales = 0;
  let orders = 0;
  for (const status of ORDER_STATUSES) {
    if (status === "cancelled") continue;
    sales += byStatus[status].sales;
    orders += byStatus[status].count;
  }

  return {
    byStatus,
    sales,
    collected: byStatus.delivered.sales,
    orders,
    cancelled: byStatus.cancelled.count,
  };
};

// One entry per day, even the days without a sale (the chart has no holes)
const fillDays = (keys: string[], rows: DailyRow[]) => {
  const byDay = new Map(rows.map((row) => [row._id, row]));
  return keys.map((date) => ({
    date,
    sales: byDay.get(date)?.sales ?? 0,
    orders: byDay.get(date)?.orders ?? 0,
  }));
};

// Shared stages ------------------------------------------------------------

// Seller groups only (an order has one group per seller)
const statusStages = (): PipelineStage[] => [
  {
    $group: {
      _id: "$sellerGroups.status",
      count: { $sum: 1 },
      sales: { $sum: "$sellerGroups.subtotal" },
    },
  },
];

const dailyStages = (): PipelineStage[] => [
  { $match: { "sellerGroups.status": { $ne: "cancelled" } } },
  {
    $group: {
      _id: {
        $dateToString: {
          format: "%Y-%m-%d",
          date: "$createdAt",
          timezone: ALGIERS_TIMEZONE,
        },
      },
      sales: { $sum: "$sellerGroups.subtotal" },
      orders: { $sum: 1 },
    },
  },
];

// ---------------------------------------------------------------------------
// GET /analytics/seller?days=30
// ---------------------------------------------------------------------------

export const getSellerAnalytics = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const sellerId = new Types.ObjectId((req as AuthRequest).user!.id);
    const days = readDays(req.query.days);
    const data = await analyticsCache.get(`seller:${sellerId}:${days}`, async () => {
    const { from, keys } = buildPeriod(days);

    // Only the seller's own part of each order (aggregate does not convert ids)
    const base: PipelineStage[] = [
      { $match: { "sellerGroups.seller": sellerId, createdAt: { $gte: from } } },
      { $unwind: "$sellerGroups" },
      { $match: { "sellerGroups.seller": sellerId } },
    ];

    const [statusRows, dailyRows, topProducts, pending, lowStock] =
      await Promise.all([
        Order.aggregate<StatusRow>([...base, ...statusStages()]),
        Order.aggregate<DailyRow>([...base, ...dailyStages()]),
        Order.aggregate([
          ...base,
          { $match: { "sellerGroups.status": { $ne: "cancelled" } } },
          { $unwind: "$sellerGroups.items" },
          {
            $group: {
              _id: "$sellerGroups.items.product",
              name: { $first: "$sellerGroups.items.name" },
              quantity: { $sum: "$sellerGroups.items.quantity" },
              sales: { $sum: "$sellerGroups.items.lineTotal" },
            },
          },
          { $sort: { quantity: -1, sales: -1 } },
          { $limit: TOP_LIST_SIZE },
          { $project: { _id: 1, name: 1, quantity: 1, sales: 1 } },
        ]),
        // Waiting for the seller RIGHT NOW (not limited to the period)
        Order.countDocuments({
          sellerGroups: { $elemMatch: { seller: sellerId, status: "pending" } },
        }),
        Product.aggregate([
          {
            $match: {
              sellerId,
              status: { $in: ["active", "out_of_stock"] },
            },
          },
          { $addFields: { stock: { $sum: "$variants.stock" } } },
          { $match: { stock: { $lte: LOW_STOCK_THRESHOLD } } },
          { $sort: { stock: 1, name: 1 } },
          { $limit: LOW_STOCK_LIST_SIZE },
          { $project: { _id: 1, name: 1, stock: 1 } },
        ]),
      ]);

    const { byStatus, sales, collected, orders, cancelled } =
      summarizeStatuses(statusRows);

    return {
      days,
      summary: { sales, collected, orders, pending, cancelled },
      byStatus,
      daily: fillDays(keys, dailyRows),
      topProducts,
      lowStock,
    };
    });

    res.status(200).json({ status: "success", data });
  } catch (error) {
    sendError(res, error);
  }
};

// ---------------------------------------------------------------------------
// GET /analytics/admin?days=30
// ---------------------------------------------------------------------------

export const getAdminAnalytics = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const days = readDays(req.query.days);
    const data = await analyticsCache.get(`admin:${days}`, async () => {
    const { from, keys } = buildPeriod(days);

    const base: PipelineStage[] = [
      { $match: { createdAt: { $gte: from } } },
      { $unwind: "$sellerGroups" },
    ];

    const notCancelled: PipelineStage = {
      $match: { "sellerGroups.status": { $ne: "cancelled" } },
    };

    const [
      statusRows,
      dailyRows,
      topSellers,
      topWilayas,
      pending,
      newCustomers,
      activeSellers,
    ] = await Promise.all([
      Order.aggregate<StatusRow>([...base, ...statusStages()]),
      Order.aggregate<DailyRow>([...base, ...dailyStages()]),
      Order.aggregate([
        ...base,
        notCancelled,
        {
          $group: {
            _id: "$sellerGroups.seller",
            name: { $first: "$sellerGroups.sellerName" },
            sales: { $sum: "$sellerGroups.subtotal" },
            orders: { $sum: 1 },
          },
        },
        { $sort: { sales: -1 } },
        { $limit: TOP_LIST_SIZE },
      ]),
      Order.aggregate([
        ...base,
        notCancelled,
        {
          $group: {
            _id: "$delivery.wilayaCode",
            nameAr: { $first: "$delivery.wilayaNameAr" },
            nameFr: { $first: "$delivery.wilayaNameFr" },
            sales: { $sum: "$sellerGroups.subtotal" },
            orders: { $sum: 1 },
          },
        },
        { $sort: { sales: -1 } },
        { $limit: TOP_LIST_SIZE },
      ]),
      Order.countDocuments({ "sellerGroups.status": "pending" }),
      User.countDocuments({ role: "customer", createdAt: { $gte: from } }),
      User.countDocuments({ role: "seller", isActive: true }),
    ]);

    const { byStatus, sales, collected, orders, cancelled } =
      summarizeStatuses(statusRows);

    return {
      days,
      summary: {
        sales,
        collected,
        orders,
        pending,
        cancelled,
        newCustomers,
        activeSellers,
      },
      byStatus,
      daily: fillDays(keys, dailyRows),
      topSellers,
      topWilayas,
    };
    });

    res.status(200).json({ status: "success", data });
  } catch (error) {
    sendError(res, error);
  }
};