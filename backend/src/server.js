import "dotenv/config";
import express from "express";
import cors from "cors";
import { createClient } from "@supabase/supabase-js";

import {
  createDemoPayment,
  simulatePayment,
} from "../demoPayment.js";

// ==========================================
// ENVIRONMENT CONFIGURATION
// ==========================================

const {
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  FRONTEND_URL,
  PORT,
} = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error("Configure backend .env first");
}

// ==========================================
// SUPABASE DATABASE
// ==========================================

const db = createClient(
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  }
);

// ==========================================
// EXPRESS SERVER
// ==========================================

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
    .filter(Boolean),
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
      "OPTIONS",
    ],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "Idempotency-Key",
    ],
  })
);

app.use(express.json({ limit: "32kb" }));

app.use("/api/v1", api);

// ==========================================
// RESPONSE HELPERS
// ==========================================

function ok(res, data, meta) {
  return res.json({
    success: true,
    data,
    ...(meta ? { meta } : {}),
  });
}

function fail(res, status, code, message) {
  return res.status(status).json({
    success: false,
    error: {
      code,
      message,
    },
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

// ==========================================
// AUTHENTICATION MIDDLEWARE
// ==========================================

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

// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/health", (req, res) => {
  return ok(res, {
    status: "ok",
    service: "PCForge API",
    recommendationMode: "catalog",
  });
});

// ==========================================
// REGISTER
// ==========================================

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
        email_confirm: true,
      });

    if (error) {
      console.error(
        "Registration error:",
        error.code
      );

      return fail(
        res,
        error.code === "email_exists" ? 409 : 422,
        "REGISTRATION_FAILED",
        "Unable to register. Check your email or existing account."
      );
    }

    return ok(res, {
      id: data.user.id,
    });
  })
);

// ==========================================
// LOGIN
// ==========================================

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
          autoRefreshToken: false,
        },
      }
    );

    const { data, error } =
      await client.auth.signInWithPassword({
        email: email.trim(),
        password,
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
      role: profile.role,
    });
  })
);

// ==========================================
// PUBLIC PRODUCT CATALOG
// ==========================================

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

      query = query.ilike(
        "name",
        `%${search}%`
      );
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
      total: count,
    });
  })
);

// ==========================================
// PRODUCT DETAILS
// ==========================================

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

// ==========================================
// SHOPPING CART HELPER
// ==========================================

async function cart(userId) {
  const rows = await get(
    db
      .from("cart_items")
      .select("quantity, product_id, products(*)")
      .eq("user_id", userId)
  );

  const total = rows.reduce((sum, item) => {
    const price = Number(
      item.products?.price || 0
    );

    return (
      sum +
      Math.round(price * 100) * item.quantity
    );
  }, 0);

  return {
    items: rows,
    total: total / 100,
  };
}

// ==========================================
// GET SHOPPING CART
// ==========================================

api.get(
  "/cart",
  auth,
  customer,
  wrap(async (req, res) => {
    return ok(
      res,
      await cart(req.user.id)
    );
  })
);

// ==========================================
// UPDATE SHOPPING CART
// ==========================================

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
          quantity,
        })
      );
    }

    return ok(
      res,
      await cart(req.user.id)
    );
  })
);

// ==========================================
// CHECKOUT VALIDATION
// ==========================================

function checkoutInput(req) {
  const {
    customer_name,
    phone,
    shipping_address,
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
    p_shipping_address: shipping_address.trim(),
  };
}

// ==========================================
// ORDER ERROR HANDLER
// ==========================================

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
      "Payment record not found.",
  };

  if (!Object.hasOwn(messages, error.message)) {
    throw error;
  }

  const status = [
    "INVALID_AMOUNT",
    "INVALID_REQUEST",
    "INVALID_DELIVERY_INFORMATION",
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

// ==========================================
// CUSTOMER ORDER HISTORY
// ==========================================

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
          ascending: false,
        })
    );

    return ok(res, orders);
  })
);

// ==========================================
// CASH ON DELIVERY - DEMONSTRATION
// ==========================================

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

// ==========================================
// DEMO ONLINE PAYMENT
// NO REAL MONEY OR CHARGES
// ==========================================

api.post(
  "/payments/demo",
  auth,
  customer,
  wrap(async (req, res) => {
    const { outcome } = req.body || {};

    const allowedOutcomes = [
      "success",
      "failed",
      "cancelled",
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
      const currentCart = await cart(
        req.user.id
      );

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
            : "Demo payment cancelled.",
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
      message:
        "Demo payment completed successfully.",
    });
  })
);

// ==========================================
// ADMIN ORDER MANAGEMENT
// ==========================================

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
          ascending: false,
        })
    );

    return ok(res, orders);
  })
);

// ==========================================
// ADMIN UPDATE ORDER STATUS
// ==========================================

api.patch(
  "/admin/orders/:id/status",
  auth,
  admin,
  wrap(async (req, res) => {
    const transitions = {
      pending: "confirmed",
      confirmed: "preparing",
      preparing: "shipped",
      shipped: "delivered",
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
      !Object.hasOwn(
        transitions,
        order.status
      ) ||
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
      updated_at: new Date().toISOString(),
    };

    // Simulated COD orders only.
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

// ==========================================
// PRODUCT VALIDATION
// ==========================================

function productInput(body = {}) {
  const {
    name,
    category,
    price,
    stock,
    description = "",
    image_url = "",
    active = true,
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
    active,
  };
}

// ==========================================
// ADMIN GET ALL PRODUCTS
// ==========================================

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
          ascending: true,
        })
    );

    return ok(res, products);
  })
);

// ==========================================
// ADMIN ADD PRODUCT
// ==========================================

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

// ==========================================
// ADMIN EDIT PRODUCT
// ==========================================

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

// ==========================================
// ADMIN DEACTIVATE PRODUCT
// ==========================================

api.delete(
  "/admin/products/:id",
  auth,
  admin,
  wrap(async (req, res) => {
    const result = await get(
      db
        .from("products")
        .update({
          active: false,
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

// ==========================================
// HARDWARE RECOMMENDATION ENGINE
// LOCAL RULE-BASED CATALOG MODE
// ==========================================

function extractBudget(prompt) {
  const question = prompt.toLowerCase();

  const patterns = [
    /(?:budget(?:\s+of)?|under|below|within|up to|less than|maximum|max)\s*(?:is\s*)?(?:₱|php\s*)?(\d[\d,]*(?:\.\d+)?)\s*(k\b)?/i,

    /(?:₱|php\s*)(\d[\d,]*(?:\.\d+)?)\s*(k\b)?/i,

    /(\d[\d,]*(?:\.\d+)?)\s*(k\b)?\s*(?:below|budget|maximum|max|pesos)/i,

    /\b(\d{4,}(?:\.\d+)?|\d{1,3}(?:,\d{3})+)\b/i,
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
      "intel",
    ],

    GPU: [
      "gpu",
      "graphics",
      "rtx",
      "video card",
      "radeon",
    ],

    RAM: [
      "ram",
      "memory",
      "ddr4",
      "ddr5",
    ],

    Motherboard: [
      "motherboard",
      "mainboard",
      "b550",
    ],

    Storage: [
      "storage",
      "ssd",
      "nvme",
      "hard drive",
    ],

    PSU: [
      "psu",
      "power supply",
    ],

    Case: [
      "case",
      "chassis",
    ],

    Cooling: [
      "cooler",
      "cooling",
      "fan",
    ],

    Peripherals: [
      "keyboard",
      "mouse",
      "monitor",
      "headset",
    ],
  };

  const requestedCategories = Object.entries(
    keywords
  )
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
        requestedCategories.includes(
          product.category
        )
      );
    });

  const gaming = [
    "gaming",
    "games",
    "valorant",
    "roblox",
    "fps",
  ].some(word => question.includes(word));

  const school = [
    "school",
    "student",
    "coding",
    "programming",
    "capstone",
    "office",
  ].some(word => question.includes(word));

  function score(product) {
    let points = 0;

    const category = product.category;

    if (
      requestedCategories.includes(category)
    ) {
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

// ==========================================
// HARDWARE FINDER API
// ==========================================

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

      console.log(
        "PCForge catalog recommendation started"
      );

      const products = await get(
        db
          .from("products")
          .select("*")
          .eq("active", true)
          .gt("stock", 0)
          .order("id", {
            ascending: true,
          })
          .limit(100)
      );

      if (!products.length) {
        return ok(res, [], {
          source: "catalog",
          mode: "rule-based",
          message: "No available products.",
        });
      }

      const recommendations =
        recommendHardware(
          products,
          prompt.trim()
        );

      const total = recommendations.reduce(
        (sum, product) =>
          sum + Number(product.price),
        0
      );

      const budget = extractBudget(prompt);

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
        source: "catalog",
        mode: "rule-based",

        budget: Number.isFinite(budget)
          ? budget
          : null,

        total,

        message:
          "Recommendations generated using catalog rules.",
      });

    } catch (error) {
      console.error(
        "PCForge Hardware Finder Error:",
        {
          name: error.name,
          code: error.code,
          message: error.message,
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

// ==========================================
// ROUTE NOT FOUND
// ==========================================

app.use((req, res) => {
  return fail(
    res,
    404,
    "NOT_FOUND",
    "Route not found."
  );
});

// ==========================================
// GLOBAL ERROR HANDLER
// ==========================================

app.use((error, req, res, next) => {
  console.error("PCForge API Error:", {
    name: error.name,
    code: error.code,
    message: error.message,
    details: error.details,
    hint: error.hint,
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

// ==========================================
// START SERVER
// ==========================================

const serverPort = Number(PORT) || 3000;

app.listen(serverPort, () => {
  console.log("");
  console.log("=================================");
  console.log("       PCFORGE API SERVER");
  console.log("=================================");
  console.log("Status: ONLINE");
  console.log(`Port: ${serverPort}`);
  console.log(
    `URL: http://localhost:${serverPort}`
  );
  console.log("Database: Supabase configured");
  console.log("Authentication: Enabled");
  console.log("Inventory: Enabled");
  console.log("Order Management: Enabled");
  console.log("Demo Payments: Enabled");
  console.log("Hardware Finder: Catalog Mode");
  console.log("=================================");
  console.log("");
});