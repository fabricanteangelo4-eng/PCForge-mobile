import { verifyMayaWebhook } from './mayaWebhookSignature.js';

const sandbox = 'https://pg-sandbox.paymaya.com';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function config() {
  const { MAYA_PUBLIC_KEY: publicKey, MAYA_SECRET_KEY: secretKey, MAYA_RETURN_ORIGIN } = process.env;
  const origin = URL.canParse(MAYA_RETURN_ORIGIN || '') ? new URL(MAYA_RETURN_ORIGIN) : null;
  if (!publicKey?.startsWith('pk-') || !secretKey?.startsWith('sk-') ||
      !origin || !(origin.protocol === 'https:' || /^http:\/\/(localhost|127\.0\.0\.1)$/.test(origin.protocol + "//" + origin.hostname))) {
    return null;
  }
  return { publicKey, secretKey, origin: origin.origin };
}

async function request(path, key, body) {
  const response = await fetch(sandbox + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Basic ${Buffer.from(key + ':').toString('base64')}`
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12000),
    redirect: 'error'
  });
  if (!response.ok) {
    const error = new Error(`Maya Sandbox returned HTTP ${response.status}.`);
    error.gatewayStatus = response.status;
    throw error;
  }
  return response.json();
}

export async function createCheckout(order, settings) {
  const returnUrl = `${settings.origin}/orders?mayaOrder=${order.id}`;
  const result = await request('/checkout/v1/checkouts', settings.publicKey, {
    totalAmount: { value: Number(order.total), currency: 'PHP' },
    requestReferenceNumber: order.id,
    redirectUrl: { success: returnUrl, failure: returnUrl, cancel: returnUrl }
  });
  const redirect = URL.canParse(result.redirectUrl || '') ? new URL(result.redirectUrl) : null;
  if (!result.checkoutId || redirect?.protocol !== 'https:') throw new Error('Invalid Maya checkout response.');
  return { id: result.checkoutId, url: redirect.href };
}

const statuses = {
  PAYMENT_SUCCESS: 'paid',
  PAYMENT_FAILED: 'failed',
  PAYMENT_CANCELLED: 'cancelled',
  PAYMENT_CANCELED: 'cancelled',
  PAYMENT_EXPIRED: 'expired'
};

export async function verifyPayment(order, settings) {
  const path = order.maya_checkout_id
    ? '/payments/v1/payments/' + encodeURIComponent(order.maya_checkout_id)
    : '/payments/v1/payment-rrns/' + encodeURIComponent(order.id);
  let result;
  try {
    result = await request(path, settings.secretKey);
  } catch (error) {
    if (error.gatewayStatus === 404) return null;
    throw error;
  }
  const payment = Array.isArray(result)
    ? result.find(item => item.requestReferenceNumber === order.id)
    : result;
  if (!payment) return null;
  if (payment.requestReferenceNumber !== order.id ||
      (payment.currency ?? payment.totalAmount?.currency) !== 'PHP' ||
      Math.round(Number(payment.amount ?? payment.totalAmount?.value) * 100) !== Math.round(Number(order.total) * 100)) {
    throw new Error('Maya payment reference, amount, or currency did not match.');
  }
  return statuses[payment.paymentStatus ?? payment.status] ?? null;
}

export function webhookReference(body, headers) {
  const keys = [process.env.MAYA_WEBHOOK_PUBLIC_KEY_1, process.env.MAYA_WEBHOOK_PUBLIC_KEY_2]
    .filter(Boolean).map(key => key.replaceAll('\\n', '\n'));
  if (!verifyMayaWebhook(body, headers, keys)) return null;
  return {
    reference: uuid.test(body.requestReferenceNumber ?? '') ? body.requestReferenceNumber : null,
    checkoutId: uuid.test(body.id ?? '') ? body.id : null
  };
}
