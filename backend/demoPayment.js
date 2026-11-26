import { randomUUID } from "node:crypto";

export function createDemoPayment(amount) {
  const total = Number(amount);

  if (!Number.isFinite(total) || total <= 0) {
    throw new Error("INVALID_AMOUNT");
  }

  return {
    id: randomUUID(),
    provider: "PCForge Demo",
    amount: total,
    currency: "PHP",
    status: "pending",
    simulation: true,
    created_at: new Date().toISOString(),
  };
}

export function simulatePayment(payment, outcome) {
  if (!payment || payment.simulation !== true) {
    throw new Error("INVALID_DEMO_PAYMENT");
  }

  if (payment.status !== "pending") {
    throw new Error("PAYMENT_ALREADY_PROCESSED");
  }

  const outcomes = {
    success: "paid",
    failed: "failed",
    cancelled: "cancelled",
  };

  if (!Object.hasOwn(outcomes, outcome)) {
    throw new Error("INVALID_PAYMENT_OUTCOME");
  }

  return {
    ...payment,
    status: outcomes[outcome],
    updated_at: new Date().toISOString(),
  };
}