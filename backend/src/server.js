import { askOllama } from "./ollama.js";
import * as maya from "./mayaSandbox.js";
import "dotenv/config";
import express from "express";
import cors from "cors";
import { createClient } from "@supabase/supabase-js";
import {
  createDemoPayment,
  simulatePayment
} from "../demoPayment.js";

const {
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  FRONTEND_URL,
  PORT
} = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error("Configure backend .env first");
}

const db = createClient(
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  }
);

const app = express();
const api = express.Router();

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:4173",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:4173",
  ...(FRONTEND_URL || "")
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean)
];

app.use(
  cors({
    origin: allowedOrigins,
    methods: [
      "GET",
      "POST",
      "PUT",
      "PATCH",
      "DELETE",
      "OPTIONS"
    ],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "Idempotency-Key"
    ]
  })
);

app.use(express.json({ limit: "32kb" }));
app.use("/api/v1", api);

function ok(res, data, meta) {
  return res.json({
    success: true,
    data,
    ...(meta ? { meta } : {})
  });
}

function fail(res, status, code, message) {
  return res.status(status).json({
    success: false,
    error: {
      code,
      message
    }
  });
}

const wrap = fn => (req, res, next) =>
  Promise.resolve()
    .then(() => fn(req, res, next))
    .catch(next);

async function get(query) {
  const { data, error } = await query;

  if (error) {
    throw error;
  }

  return data;
}

const auth = wrap(async (req, res, next) => {
  const token = req.headers.authorization?.match(
    /^Bearer (.+)$/
  )?.[1];

  if (!token) {
    return fail(
      res,
      401,
      "UNAUTHORIZED",
      "Please sign in first."
    );
  }

  const { data, error } = await db.auth.getUser(token);

  if (error || !data?.user) {
    return fail(
      res,
      401,
      "UNAUTHORIZED",
      "Invalid session. Please sign in again."
    );
  }

  req.user = data.user;

  const profile = await get(
    db
      .from("profiles")
      .select("role")
      .eq("id", req.user.id)
      .maybeSingle()
  );

  if (!profile) {
    return fail(
      res,
      403,
      "PROFILE_NOT_FOUND",
      "User profile not found."
    );
  }

  req.role = profile.role;

  next();
});

const role = requiredRole => (req, res, next) => {
  if (req.role !== requiredRole) {
    return fail(
      res,
      403,
      "FORBIDDEN",
      "Access denied."
    );
  }

  next();
};

const customer = role("customer");
const admin = role("admin");

app.get("/health", (req, res) => {
  return ok(res, {
    status: "ok",
    service: "PCForge API",
    recommendationMode: "ollama-with-catalog-fallback",
    aiProvider: "ollama",
    aiModel: process.env.OLLAMA_MODEL || "llama3.2:3b"
  });
});

api.post(
  "/auth/register",
  wrap(async (req, res) => {
    const { email, password } = req.body || {};

    if (
      typeof email !== "string" ||
      !email.includes("@") ||
      typeof password !== "string" ||
      password.length < 8
    ) {
      return fail(
        res,
        422,
        "VALIDATION",
        "Enter a valid email and password with at least 8 characters."
      );
    }

    const { data, error } =
      await db.auth.admin.createUser({
        email: email.trim(),
        password,
        email_confirm: true
      });

    if (error) {
      console.error("Registration error:", error.code);

      return fail(
        res,
        error.code === "email_exists" ? 409 : 422,
        "REGISTRATION_FAILED",
        "Unable to register. Check your email or existing account."
      );
    }

    return ok(res, {
      id: data.user.id
    });
  })
);

api.post(
  "/auth/login",
  wrap(async (req, res) => {
    const { email, password } = req.body || {};

    if (
      typeof email !== "string" ||
      typeof password !== "string"
    ) {
      return fail(
        res,
        422,
        "VALIDATION",
        "Email and password are required."
      );
    }

    const client = createClient(
      SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false
        }
      }
    );

    const { data, error } =
      await client.auth.signInWithPassword({
        email: email.trim(),
        password
      });

    if (error || !data?.session) {
      return fail(
        res,
        401,
        "INVALID_CREDENTIALS",
        "Invalid email or password."
      );
    }

    const profile = await get(
      db
        .from("profiles")
        .select("role")
        .eq("id", data.user.id)
        .maybeSingle()
    );

    if (!profile) {
      return fail(
        res,
        403,
        "PROFILE_NOT_FOUND",
        "User profile not found."
      );
    }

    return ok(res, {
      token: data.session.access_token,
      role: profile.role
    });
  })
);

api.get(
  "/products",
  wrap(async (req, res) => {
    let query = db
      .from("products")
      .select("*", { count: "exact" })
      .eq("active", true);

    if (req.query.search) {
      const search = String(req.query.search)
        .trim()
        .slice(0, 80);

      query = query.ilike("name", `%${search}%`);
    }

    if (req.query.category) {
      query = query.eq(
        "category",
        String(req.query.category)
      );
    }

    const page = Math.max(
      1,
      Math.min(
        1000,
        Math.floor(Number(req.query.page) || 1)
      )
    );

    const limit = 24;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { data, error, count } = await query
      .order("id", { ascending: true })
      .range(from, to);

    if (error) {
      throw error;
    }

    return ok(res, data, {
      page,
      total: count
    });
  })
);

api.get(
  "/products/:id",
  wrap(async (req, res) => {
    const product = await get(
      db
        .from("products")
        .select("*")
        .eq("active", true)
        .eq("id", req.params.id)
        .maybeSingle()
    );

    if (!product) {
      return fail(
        res,
        404,
        "NOT_FOUND",
        "Product not found."
      );
    }

    return ok(res, product);
  })
);

async function cart(userId) {
  const rows = await get(
    db
      .from("cart_items")
      .select("quantity, product_id, products(*)")
      .eq("user_id", userId)
  );

  const total = rows.reduce((sum, item) => {
    const price = Number(item.products?.price || 0);

    return (
      sum +
      Math.round(price * 100) * item.quantity
    );
  }, 0);

  return {
    items: rows,
    total: total / 100
  };
}

api.get(
  "/cart",
  auth,
  customer,
  wrap(async (req, res) => {
    return ok(res, await cart(req.user.id));
  })
);

api.put(
  "/cart/:id",
  auth,
  customer,
  wrap(async (req, res) => {
    const { quantity } = req.body || {};
    const productId = req.params.id;

    if (
      !Number.isInteger(quantity) ||
      quantity < 0 ||
      quantity > 100
    ) {
      return fail(
        res,
        422,
        "VALIDATION",
        "Invalid quantity."
      );
    }

    if (quantity === 0) {
      await get(
        db
          .from("cart_items")
          .delete()
          .eq("user_id", req.user.id)
          .eq("product_id", productId)
      );
    } else {
      const product = await get(
        db
          .from("products")
          .select("stock, active")
          .eq("id", productId)
          .maybeSingle()
      );

      if (
        !product ||
        !product.active ||
        product.stock < quantity
      ) {
        return fail(
          res,
          409,
          "STOCK_CONFLICT",
          "Not enough available stock."
        );
      }

      await get(
        db.from("cart_items").upsert({
          user_id: req.user.id,
          product_id: productId,
          quantity
        })
      );
    }

    return ok(res, await cart(req.user.id));
  })
);

function checkoutInput(req) {
  const {
    customer_name,
    phone,
    shipping_address
  } = req.body || {};

  const key = req.get("Idempotency-Key");

  const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (
    !uuid.test(key || "") ||
    typeof customer_name !== "string" ||
    customer_name.trim().length < 2 ||
    customer_name.length > 120 ||
    typeof phone !== "string" ||
    phone.trim().length < 7 ||
    phone.length > 30 ||
    typeof shipping_address !== "string" ||
    shipping_address.trim().length < 10 ||
    shipping_address.length > 500
  ) {
    return null;
  }

  return {
    p_user_id: req.user.id,
    p_idempotency_key: key,
    p_customer_name: customer_name.trim(),
    p_phone: phone.trim(),
    p_shipping_address: shipping_address.trim()
  };
}

function orderError(res, error) {
  const messages = {
    CART_EMPTY: "Your cart is empty.",
    PRODUCT_NOT_FOUND: "Product not found.",
    PRODUCT_INACTIVE: "Product is unavailable.",
    INSUFFICIENT_STOCK: "Not enough stock.",
    INVALID_PRICE: "Invalid product price.",
    INVALID_AMOUNT: "Invalid payment amount.",
    INVALID_REQUEST: "Invalid payment request.",
    INVALID_DELIVERY_INFORMATION:
      "Invalid delivery information.",
    PAYMENT_METHOD_CONFLICT:
      "This checkout key belongs to another payment method.",
    PAYMENT_RECORD_NOT_FOUND:
      "Payment record not found."
  };

  if (!Object.hasOwn(messages, error.message)) {
    throw error;
  }

  const status = [
    "INVALID_AMOUNT",
    "INVALID_REQUEST",
    "INVALID_DELIVERY_INFORMATION"
  ].includes(error.message)
    ? 422
    : 409;

  return fail(
    res,
    status,
    error.message,
    messages[error.message]
  );
}

async function applyMayaResult(order, status) {
  if (!status) return order;

  return get(
    db.rpc("pcforge_settle_maya", {
      p_order_id: order.id,
      p_result: status
    })
  );
}

api.post(
  "/payments/maya",
  auth,
  customer,
  wrap(async (req, res) => {
    const settings = maya.config();

    if (!settings) {
      return fail(
        res,
        503,
        "MAYA_NOT_CONFIGURED",
        "Maya Sandbox is not configured."
      );
    }

    const input = checkoutInput(req);

    if (!input) {
      return fail(
        res,
        422,
        "VALIDATION",
        "Delivery details and Idempotency-Key are required."
      );
    }

    const { data: order, error } = await db.rpc(
      "pcforge_place_order",
      {
        ...input,
        p_method: "maya"
      }
    );

    if (error) {
      return orderError(res, error);
    }

    if (order.payment_status !== "pending") {
      return fail(
        res,
        409,
        "PAYMENT_CLOSED",
        "This payment attempt is closed. Check Orders for its result."
      );
    }

    if (order.maya_checkout_url) {
      return ok(res, {
        redirectUrl: order.maya_checkout_url
      });
    }

    const claimed = await get(
      db
        .from("orders")
        .update({ maya_start_claimed: true })
        .eq("id", order.id)
        .eq("maya_start_claimed", false)
        .eq("payment_status", "pending")
        .select("id")
        .maybeSingle()
    );

    if (!claimed) {
      return fail(
        res,
        409,
        "MAYA_CHECK_PENDING",
        "Checkout was already started. Open Orders to check its status."
      );
    }

    let checkout;

    try {
      checkout = await maya.createCheckout(
        order,
        settings
      );
    } catch (error) {
      if (
        [400, 401, 403, 422].includes(
          error.gatewayStatus
        )
      ) {
        await applyMayaResult(order, "failed");

        return fail(
          res,
          502,
          "MAYA_REJECTED",
          error.message +
            " Check the sandbox configuration and start a new order."
        );
      }

      return fail(
        res,
        502,
        "MAYA_UNAVAILABLE",
        "Could not confirm checkout creation. Check Orders before trying again."
      );
    }

    await get(
      db
        .from("orders")
        .update({
          maya_checkout_id: checkout.id,
          maya_checkout_url: checkout.url
        })
        .eq("id", order.id)
    );

    return ok(res, {
      redirectUrl: checkout.url
    });
  })
);

api.post(
  "/payments/maya/:id/check",
  auth,
  customer,
  wrap(async (req, res) => {
    const settings = maya.config();

    if (!settings) {
      return fail(
        res,
        503,
        "MAYA_NOT_CONFIGURED",
        "Maya Sandbox is not configured."
      );
    }

    const order = await get(
      db
        .from("orders")
        .select("*")
        .eq("id", req.params.id)
        .eq("user_id", req.user.id)
        .eq("payment_method", "maya")
        .maybeSingle()
    );

    if (!order) {
      return fail(
        res,
        404,
        "NOT_FOUND",
        "Payment order not found."
      );
    }

    if (order.payment_status !== "pending") {
      return ok(res, {
        payment_status: order.payment_status
      });
    }

    try {
      const updated = await applyMayaResult(
        order,
        await maya.verifyPayment(order, settings)
      );

      return ok(res, {
        payment_status: updated.payment_status
      });
    } catch (error) {
      console.warn(
        "Maya payment verification failed:",
        error.message
      );

      return fail(
        res,
        502,
        "MAYA_VERIFY_FAILED",
        "Payment could not be verified. Try Check payment again."
      );
    }
  })
);

api.post(
  "/webhooks/maya",
  wrap(async (req, res) => {
    const event = maya.webhookReference(
      req.body,
      req.headers
    );

    if (event === null) {
      return fail(
        res,
        401,
        "INVALID_SIGNATURE",
        "Maya webhook signature or timestamp is invalid."
      );
    }

    if (!event.reference && !event.checkoutId) {
      return ok(res, {
        acknowledged: true
      });
    }

    const settings = maya.config();

    if (!settings) {
      return fail(
        res,
        503,
        "MAYA_NOT_CONFIGURED",
        "Maya Sandbox is not configured."
      );
    }

    const order = await get(
      db
        .from("orders")
        .select("*")
        .eq(
          event.reference ? "id" : "maya_checkout_id",
          event.reference ?? event.checkoutId
        )
        .eq("payment_method", "maya")
        .maybeSingle()
    );

    if (order?.payment_status === "pending") {
      const result = await maya.verifyPayment(
        order,
        settings
      );

      if (!result) {
        return fail(
          res,
          503,
          "MAYA_STATUS_PENDING",
          "Final payment status not available yet."
        );
      }

      await applyMayaResult(order, result);
    }

    if (order) {
      console.info(
        "Maya webhook acknowledged for order",
        order.id
      );
    }

    return ok(res, {
      acknowledged: true
    });
  })
);

api.get(
  "/orders",
  auth,
  customer,
  wrap(async (req, res) => {
    const orders = await get(
      db
        .from("orders")
        .select(
          "*, order_items(*, products(name, image_url, category))"
        )
        .eq("user_id", req.user.id)
        .order("created_at", {
          ascending: false
        })
    );

    return ok(res, orders);
  })
);

api.post(
  "/orders",
  auth,
  customer,
  wrap(async (req, res) => {
    const input = checkoutInput(req);

    if (!input) {
      return fail(
        res,
        422,
        "VALIDATION",
        "Valid delivery information and Idempotency-Key required."
      );
    }

    const { data, error } = await db.rpc(
      "place_cod_order",
      input
    );

    if (error) {
      return orderError(res, error);
    }

    if (data?.payment_method !== "cod") {
      return fail(
        res,
        409,
        "PAYMENT_METHOD_CONFLICT",
        "This checkout belongs to another payment method."
      );
    }

    return ok(res, data);
  })
);

api.post(
  "/payments/demo",
  auth,
  customer,
  wrap(async (req, res) => {
    const { outcome } = req.body || {};

    const allowedOutcomes = [
      "success",
      "failed",
      "cancelled"
    ];

    if (!allowedOutcomes.includes(outcome)) {
      return fail(
        res,
        422,
        "INVALID_OUTCOME",
        "Invalid demo payment outcome."
      );
    }

    if (outcome !== "success") {
      const currentCart = await cart(req.user.id);

      if (!currentCart.items.length) {
        return fail(
          res,
          409,
          "CART_EMPTY",
          "Your cart is empty."
        );
      }

      if (
        !Number.isFinite(currentCart.total) ||
        currentCart.total <= 0
      ) {
        return fail(
          res,
          422,
          "INVALID_AMOUNT",
          "Invalid cart total."
        );
      }

      const payment = createDemoPayment(
        currentCart.total
      );

      const result = simulatePayment(
        payment,
        outcome
      );

      return ok(res, {
        ...result,
        simulation: true,
        persisted: false,
        message:
          outcome === "failed"
            ? "Demo payment failed. Please try again."
            : "Demo payment cancelled."
      });
    }

    const input = checkoutInput(req);

    if (!input) {
      return fail(
        res,
        422,
        "VALIDATION",
        "Valid delivery information and Idempotency-Key required."
      );
    }

    const { data, error } = await db.rpc(
      "place_demo_order",
      input
    );

    if (error) {
      return orderError(res, error);
    }

    return ok(res, {
      ...data,
      status: "paid",
      simulation: true,
      persisted: true,
      message: "Demo payment completed successfully."
    });
  })
);

api.get(
  "/admin/orders",
  auth,
  admin,
  wrap(async (req, res) => {
    const orders = await get(
      db
        .from("orders")
        .select(
          "*, order_items(*, products(name, image_url, category))"
        )
        .order("created_at", {
          ascending: false
        })
    );

    return ok(res, orders);
  })
);

api.patch(
  "/admin/orders/:id/status",
  auth,
  admin,
  wrap(async (req, res) => {
    const transitions = {
      pending: "confirmed",
      confirmed: "preparing",
      preparing: "shipped",
      shipped: "delivered"
    };

    const { status } = req.body || {};

    const order = await get(
      db
        .from("orders")
        .select("*")
        .eq("id", req.params.id)
        .maybeSingle()
    );

    if (!order) {
      return fail(
        res,
        404,
        "NOT_FOUND",
        "Order not found."
      );
    }

    if (
      !Object.hasOwn(transitions, order.status) ||
      transitions[order.status] !== status
    ) {
      return fail(
        res,
        409,
        "INVALID_STATUS",
        "Invalid order status transition."
      );
    }

    const updates = {
      status,
      updated_at: new Date().toISOString()
    };

    if (
      status === "delivered" &&
      order.payment_method === "cod"
    ) {
      updates.payment_status = "paid";
    }

    const result = await get(
      db
        .from("orders")
        .update(updates)
        .eq("id", order.id)
        .eq("status", order.status)
        .select()
        .maybeSingle()
    );

    if (!result) {
      return fail(
        res,
        409,
        "STATUS_CONFLICT",
        "Order status changed. Refresh and retry."
      );
    }

    return ok(res, result);
  })
);

function productInput(body = {}) {
  const {
    name,
    category,
    price,
    stock,
    description = "",
    image_url = "",
    active = true
  } = body || {};

  if (
    typeof name !== "string" ||
    !name.trim() ||
    typeof category !== "string" ||
    !category.trim() ||
    !Number.isFinite(price) ||
    price < 0 ||
    !Number.isInteger(stock) ||
    stock < 0 ||
    typeof description !== "string" ||
    typeof image_url !== "string" ||
    typeof active !== "boolean"
  ) {
    return null;
  }

  return {
    name: name.trim(),
    category: category.trim(),
    price,
    stock,
    description,
    image_url,
    active
  };
}

api.get(
  "/admin/products",
  auth,
  admin,
  wrap(async (req, res) => {
    const products = await get(
      db
        .from("products")
        .select("*")
        .order("id", {
          ascending: true
        })
    );

    return ok(res, products);
  })
);

api.post(
  "/admin/products",
  auth,
  admin,
  wrap(async (req, res) => {
    const product = productInput(req.body);

    if (!product) {
      return fail(
        res,
        422,
        "VALIDATION",
        "Invalid product information."
      );
    }

    const result = await get(
      db
        .from("products")
        .insert(product)
        .select()
        .single()
    );

    return ok(res, result);
  })
);

api.put(
  "/admin/products/:id",
  auth,
  admin,
  wrap(async (req, res) => {
    const product = productInput(req.body);

    if (!product) {
      return fail(
        res,
        422,
        "VALIDATION",
        "Invalid product information."
      );
    }

    const result = await get(
      db
        .from("products")
        .update(product)
        .eq("id", req.params.id)
        .select()
        .maybeSingle()
    );

    if (!result) {
      return fail(
        res,
        404,
        "NOT_FOUND",
        "Product not found."
      );
    }

    return ok(res, result);
  })
);

api.delete(
  "/admin/products/:id",
  auth,
  admin,
  wrap(async (req, res) => {
    const result = await get(
      db
        .from("products")
        .update({
          active: false
        })
        .eq("id", req.params.id)
        .select()
    );

    if (!result.length) {
      return fail(
        res,
        404,
        "NOT_FOUND",
        "Product not found."
      );
    }

    return ok(res, result);
  })
);

function extractBudget(prompt) {
  const question = prompt.toLowerCase();

  const patterns = [
    /(?:budget(?:\s+of)?|under|below|within|up to|less than|maximum|max)\s*(?:is\s*)?(?:₱|php\s*)?(\d[\d,]*(?:\.\d+)?)\s*(k\b)?/i,

    /(?:₱|php\s*)(\d[\d,]*(?:\.\d+)?)\s*(k\b)?/i,

    /(\d[\d,]*(?:\.\d+)?)\s*(k\b)?\s*(?:below|budget|maximum|max|pesos)/i
  ];

  for (const pattern of patterns) {
    const match = question.match(pattern);

    if (match) {
      let amount = Number(
        match[1].replace(/,/g, "")
      );

      if (match[2]) {
        amount *= 1000;
      }

      if (
        Number.isFinite(amount) &&
        amount >= 0
      ) {
        return amount;
      }
    }
  }

  return Infinity;
}

function recommendHardware(products, prompt) {
  const question = prompt.toLowerCase();
  const budget = extractBudget(question);

  const keywords = {
    CPU: [
      "cpu",
      "processor",
      "ryzen",
      "intel"
    ],
    GPU: [
      "gpu",
      "graphics",
      "rtx",
      "video card",
      "radeon"
    ],
    RAM: [
      "ram",
      "memory",
      "ddr4",
      "ddr5"
    ],
    Motherboard: [
      "motherboard",
      "mainboard",
      "b550"
    ],
    Storage: [
      "storage",
      "ssd",
      "nvme",
      "hard drive"
    ],
    PSU: [
      "psu",
      "power supply"
    ],
    Case: [
      "case",
      "chassis"
    ],
    Cooling: [
      "cooler",
      "cooling",
      "fan"
    ],
    Peripherals: [
      "keyboard",
      "mouse",
      "monitor",
      "headset"
    ]
  };

  const requestedCategories = Object.entries(keywords)
    .filter(([category, words]) =>
      words.some(word => {
        const escaped = word.replace(
          /[.*+?^${}()|[\]\\]/g,
          "\\$&"
        );

        return new RegExp(
          `\\b${escaped}\\b`,
          "i"
        ).test(question);
      })
    )
    .map(([category]) => category);

  const available = products
    .filter(product => {
      const price = Number(product.price);

      return (
        Number(product.stock) > 0 &&
        Number.isFinite(price) &&
        price >= 0 &&
        price <= budget
      );
    })
    .filter(product => {
      return (
        requestedCategories.length === 0 ||
        requestedCategories.includes(product.category)
      );
    });

  const gaming = [
    "gaming",
    "games",
    "valorant",
    "roblox",
    "fps"
  ].some(word => question.includes(word));

  const school = [
    "school",
    "student",
    "coding",
    "programming",
    "capstone",
    "office"
  ].some(word => question.includes(word));

  function score(product) {
    let points = 0;
    const category = product.category;

    if (requestedCategories.includes(category)) {
      points += 20;
    }

    if (gaming) {
      if (category === "GPU") points += 15;
      if (category === "CPU") points += 12;
      if (category === "RAM") points += 8;
      if (category === "Storage") points += 5;
    }

    if (school) {
      if (category === "CPU") points += 12;
      if (category === "RAM") points += 10;
      if (category === "Storage") points += 8;
    }

    const name = String(
      product.name || ""
    ).toLowerCase();

    const words = question
      .split(/\s+/)
      .filter(word => word.length >= 3);

    for (const word of words) {
      if (name.includes(word)) {
        points += 2;
      }
    }

    return points;
  }

  available.sort((a, b) => {
    const difference = score(b) - score(a);

    if (difference !== 0) {
      return difference;
    }

    return Number(a.price) - Number(b.price);
  });

  const recommendations = [];
  let remainingBudget = budget;

  for (const product of available) {
    if (recommendations.length >= 3) {
      break;
    }

    const price = Number(product.price);

    if (price <= remainingBudget) {
      recommendations.push(product);
      remainingBudget -= price;
    }
  }

  return recommendations;
}

let aiBusy = false;

api.post(
  "/ai/discover",
  wrap(async (req, res) => {
    const { prompt } = req.body || {};

    if (
      typeof prompt !== "string" ||
      !prompt.trim() ||
      prompt.length > 500
    ) {
      return fail(
        res,
        422,
        "VALIDATION",
        "Enter a question up to 500 characters."
      );
    }

    try {
      const startedAt = Date.now();

      const products = await get(
        db
          .from("products")
          .select("*")
          .eq("active", true)
          .gt("stock", 0)
          .order("id", {
            ascending: true
          })
          .limit(100)
      );

      const budget = extractBudget(prompt);

      const availableProducts = products.filter(product => {
        const price = Number(product.price);

        return (
          Number(product.stock) > 0 &&
          Number.isFinite(price) &&
          price >= 0 &&
          price <= budget
        );
      });

      let recommendations = [];
      let answer = "";
      let source = "ollama";
      let mode = "ai";
      let total = 0;

      try {
        if (aiBusy) {
          throw new Error("AI is processing another request");
        }

        aiBusy = true;

        let result;

        try {
          console.log("Connecting to Ollama AI...");

          result = await askOllama(
            prompt.trim(),
            availableProducts
          );
        } finally {
          aiBusy = false;
        }

        if (
          !result ||
          typeof result.answer !== "string" ||
          !result.answer.trim()
        ) {
          throw new Error("Invalid AI response");
        }

        const selectedIds = new Set();

        const productIds = Array.isArray(result.productIds)
          ? result.productIds
          : [];

        for (const id of productIds) {
          const product = availableProducts.find(
            p => String(p.id) === String(id)
          );

          if (!product) {
            continue;
          }

          if (selectedIds.has(String(product.id))) {
            continue;
          }

          const price = Number(product.price);

          if (total + price > budget) {
            continue;
          }

          recommendations.push(product);

          selectedIds.add(String(product.id));

          total += price;

          if (recommendations.length >= 3) {
            break;
          }
        }

        answer = result.answer.trim();

        console.log("Ollama AI response successful");

      } catch (error) {
        console.warn(
          "Ollama unavailable:",
          error.message
        );

        source = "catalog";
        mode = "rule-based";

        recommendations = recommendHardware(
          products,
          prompt.trim()
        );

        total = recommendations.reduce(
          (sum, product) =>
            sum + Number(product.price),
          0
        );

        answer = recommendations.length
          ? "AI is temporarily unavailable. Here are recommendations based on our product catalog."
          : "AI is temporarily unavailable and no matching products were found.";
      }

      console.log(
        "Recommendation source:",
        source
      );

      console.log(
        "Recommendations found:",
        recommendations.length
      );

      console.log(
        "Recommendation completed in:",
        Date.now() - startedAt,
        "ms"
      );

      return ok(res, recommendations, {
        source,
        mode,
        answer,
        message: answer,
        model:
          source === "ollama"
            ? process.env.OLLAMA_MODEL || "llama3.2:3b"
            : null,
        budget:
          Number.isFinite(budget)
            ? budget
            : null,
        total
      });

    } catch (error) {
      console.error(
        "PCForge Hardware Finder Error:",
        {
          name: error.name,
          code: error.code,
          message: error.message
        }
      );

      return fail(
        res,
        500,
        "RECOMMENDATION_ERROR",
        "Unable to load hardware recommendations."
      );
    }
  })
);

app.use((req, res) => {
  return fail(
    res,
    404,
    "NOT_FOUND",
    "Route not found."
  );
});

app.use((error, req, res, next) => {
  console.error("PCForge API Error:", {
    name: error.name,
    code: error.code,
    message: error.message,
    details: error.details,
    hint: error.hint
  });

  if (res.headersSent) {
    return next(error);
  }

  if (error.type === "entity.parse.failed") {
    return fail(
      res,
      400,
      "INVALID_JSON",
      "Invalid JSON request."
    );
  }

  if (error.type === "entity.too.large") {
    return fail(
      res,
      413,
      "REQUEST_TOO_LARGE",
      "Request is too large."
    );
  }

  return fail(
    res,
    500,
    "SERVER_ERROR",
    "Unexpected server error."
  );
});

const serverPort = Number(PORT) || 3000;

app.listen(serverPort, () => {
  console.log("");
  console.log("=================================");
  console.log("       PCFORGE API SERVER");
  console.log("=================================");
  console.log("Status: ONLINE");
  console.log(`Port: ${serverPort}`);
  console.log(`URL: http://localhost:${serverPort}`);
  console.log("Database: Supabase configured");
  console.log("Authentication: Enabled");
  console.log("Inventory: Enabled");
  console.log("Order Management: Enabled");
  console.log("Demo Payments: Enabled");
  console.log("Hardware Finder: Ollama AI");
  console.log(
    `AI Model: ${process.env.OLLAMA_MODEL || "llama3.2:3b"}`
  );
  console.log("Catalog Fallback: Enabled");
  console.log("=================================");
  console.log("");
});