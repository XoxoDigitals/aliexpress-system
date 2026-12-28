import { z } from "zod";
import { MAX_QUANTITY } from "./utils";

const money = z.coerce.number().finite().min(0).max(1_000_000);
// Coercion alone would turn a blank price into 0.
const requiredMoney = z.preprocess((v) => (v === "" || v === null ? undefined : v), money);
const positiveMoney = z.coerce.number().finite().positive().max(10_000_000);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => v || null);
const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "http:" || u.protocol === "https:";
    } catch {
      return false;
    }
  }, "Enter a valid http(s) link");

const orderNumber = z
  .string()
  .trim()
  .min(1, "Order ID is required")
  .max(60)
  .regex(/^[A-Za-z0-9#._\/ -]+$/, "Use letters, numbers, spaces, or # . _ / -");

const quantity = z.coerce.number().int("Use a whole number").min(1, "At least 1").max(MAX_QUANTITY);

const customerDetails = z.string().trim().min(1, "Paste the customer details").max(1000);
const variantName = z.string().trim().min(1, "Required").max(200);

export const orderCreateSchema = z.object({
  orderNumber: z
    .union([z.literal(""), orderNumber])
    .optional()
    .nullable()
    .transform((v) => v || null), // generated when blank
  clientId: z.string().optional(), // required for admin, ignored for clients
  assignedToId: z.string().optional().nullable(), // admin only
  clientReference: optionalText(120),
  customerDetails,
  productUrl: httpUrl,
  variantName,
  quantity: quantity.default(1),
  cardInfo: optionalText(1000),
});

// Fields left out are not changed. A blank cardInfo keeps the saved one.
export const orderUpdateSchema = z.object({
  orderNumber: orderNumber.optional(),
  clientReference: z.string().trim().max(120).optional(), // admin only
  customerDetails: customerDetails.optional(),
  productUrl: httpUrl.optional(),
  variantName: variantName.optional(),
  quantity: quantity.optional(),
  cardInfo: z.string().trim().max(1000).optional(),
});

export const assignSchema = z.object({
  orderIds: z.array(z.string().min(1)).min(1).max(500),
  teamMemberId: z.string().min(1).nullable(),
});

const accountName = z.string().trim().min(1, "Account name is required").max(160);

export const boxSchema = z.object({ accountName, price: requiredMoney });

export const processSchema = z.object({
  updatedAt: z.string().datetime(), // the version of the order the user was looking at
  boxes: z
    .array(boxSchema)
    .min(1)
    .max(MAX_QUANTITY),
});

export const priceSchema = z.object({
  boxes: z.array(z.object({ id: z.string().min(1), price: requiredMoney })).min(1).max(MAX_QUANTITY),
});

export const accountNameSchema = z.object({ boxId: z.string().min(1), accountName });

export const expireSchema = z.object({ boxIds: z.array(z.string().min(1)).min(1).max(MAX_QUANTITY) });

export const rateSchema = z.object({ rate: z.coerce.number().finite().min(0.01, "Enter a rate greater than 0").max(10_000_000) });

export const trackingSchema = z.object({
  complete: z.boolean().default(false), // finish even though there are fewer boxes than units
  boxes: z
    .array(
      z.object({
        id: z.string().min(1),
        trackingNumber: z.string().trim().min(3, "Tracking number is too short").max(120),
        carrier: optionalText(60),
      })
    )
    .max(MAX_QUANTITY),
}).refine((v) => v.complete || v.boxes.length > 0, { path: ["boxes"], message: "Enter at least one tracking number" });

export const paymentSchema = z.object({
  clientId: z.string().min(1),
  amount: positiveMoney,
  note: optionalText(300),
  orderIds: z.array(z.string().min(1)).max(1000).optional(),
});

const password = z.string().min(8, "At least 8 characters").max(200);

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password").max(200),
  newPassword: password,
});

export const createUserSchema = z
  .object({
    email: z.string().trim().email().max(200),
    name: z.string().trim().min(1, "Required").max(120),
    password,
    role: z.enum(["CLIENT", "TEAM", "ADMIN"]),
    ratePerOrder: money.optional().nullable(),
    showPurchasePrice: z.boolean().optional(),
  })
  .refine((v) => v.role !== "CLIENT" || (v.ratePerOrder != null && v.ratePerOrder > 0), {
    path: ["ratePerOrder"],
    message: "Clients need a rate greater than 0",
  });

export const updateUserSchema = z.object({
  email: z.string().trim().email().max(200).optional(),
  name: z.string().trim().min(1).max(120).optional(),
  password: password.optional().or(z.literal("")),
  active: z.boolean().optional(),
  ratePerOrder: z.coerce.number().finite().positive().max(1_000_000).optional(),
  showPurchasePrice: z.boolean().optional(),
});

export type OrderCreateInput = z.infer<typeof orderCreateSchema>;
