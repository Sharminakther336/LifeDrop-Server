
// Funding (Stripe Checkout, TEST mode for this assignment).
//   GET  /api/funds           private, list + total  -> data: { items, totalAmount, totalFunds }
//   POST /api/funds/checkout  private, { amount } in USD dollars -> data: { url, sessionId }
//   POST /api/funds/verify    private, { sessionId } after returning from Stripe
//   POST /api/funds/webhook   Stripe webhook (raw body, mounted in app.js)

import { Router } from 'express';
import Stripe from 'stripe';
import { env } from '../../config/env.js';
import { getCollection } from '../../config/db.js';
import { requireActive, requireAuth } from '../../middleware/auth.js';
import {
  ApiError,
  asyncHandler,
  normalizeFund,
  parsePagination,
  paginationMeta,
  requireString,
  sendSuccess,
} from '../../utils/http.js';

export const fundsRouter = Router();

let stripe = null;

function getStripe() {
  if (!env.stripeSecretKey) {
    throw new ApiError(
      503,
      'Stripe is not configured. Set STRIPE_SECRET_KEY (test key) in the server .env file.'
    );
  }

  if (!stripe) stripe = new Stripe(env.stripeSecretKey);

  return stripe;
}

// Save a paid Checkout session exactly once (idempotent by stripeSessionId).
async function recordFund(session, fallbackUser) {
  const metadata = session.metadata || {};

  const amount =
    (session.amount_total ??
      Math.round(Number(metadata.amount || 0) * 100)) / 100;

  const doc = {
    userId: metadata.userId || fallbackUser?.id || '',
    name:
      metadata.name ||
      fallbackUser?.name ||
      session.customer_details?.name ||
      '',
    email:
      metadata.email ||
      fallbackUser?.email ||
      session.customer_details?.email ||
      '',
    amount,
    currency: session.currency || env.stripeCurrency,
    stripeSessionId: session.id,
    paymentStatus: session.payment_status || 'paid',
    createdAt: new Date(),
  };

  const funds = await getCollection('funds');

  await funds.updateOne(
    { stripeSessionId: session.id },
    { $setOnInsert: doc },
    { upsert: true }
  );

  const saved = await funds.findOne({ stripeSessionId: session.id });

  return normalizeFund(saved);
}

fundsRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const pagination = parsePagination(req.query);
    const funds = await getCollection('funds');

    const [docs, total, totals] = await Promise.all([
      funds
        .find({})
        .sort({ createdAt: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .toArray(),

      funds.countDocuments({}),

      funds
        .aggregate([
          {
            $group: {
              _id: null,
              totalAmount: { $sum: '$amount' },
            },
          },
        ])
        .toArray(),
    ]);

    return sendSuccess(
      res,
      {
        items: docs.map(normalizeFund),
        totalAmount: totals[0]?.totalAmount || 0,
        totalFunds: total,
      },
      { pagination: paginationMeta(pagination, total) }
    );
  })
);

fundsRouter.post(
  '/checkout',
  requireAuth,
  requireActive,
  asyncHandler(async (req, res) => {
    const amount = Number(req.body?.amount);

    if (!Number.isFinite(amount) || amount < 1 || amount > 10000) {
      throw new ApiError(
        400,
        'amount must be a number between 1 and 10000 (USD).'
      );
    }

    const session = await getStripe().checkout.sessions.create({
      mode: 'payment',

      // Stripe now manages the available payment methods
      // through the Dashboard payment method settings.
      customer_email: req.user.email || undefined,

      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: env.stripeCurrency,
            unit_amount: Math.round(amount * 100),
            product_data: {
              name: 'LifeDrop Funding',
              description:
                'Donation to support LifeDrop blood donation activities (test mode).',
            },
          },
        },
      ],

      success_url: `${env.clientUrl}/funding?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${env.clientUrl}/funding?canceled=1`,

      metadata: {
        userId: req.user.id,
        name: req.user.name || '',
        email: req.user.email || '',
        amount: String(amount),
      },
    });

    return sendSuccess(res, {
      url: session.url,
      sessionId: session.id,
    });
  })
);

fundsRouter.post(
  '/verify',
  requireAuth,
  asyncHandler(async (req, res) => {
    const sessionId = requireString(req.body?.sessionId, 'sessionId', {
      max: 300,
    });

    let session;

    try {
      session = await getStripe().checkout.sessions.retrieve(sessionId);
    } catch {
      throw new ApiError(
        400,
        'Could not find that Stripe checkout session.'
      );
    }

    if (session.payment_status !== 'paid') {
      throw new ApiError(400, 'Payment is not completed yet.');
    }

    if (
      session.metadata?.userId &&
      session.metadata.userId !== req.user.id
    ) {
      throw new ApiError(
        403,
        'Forbidden: this payment belongs to another user.'
      );
    }

    const fund = await recordFund(session, req.user);

    return sendSuccess(res, fund, {
      message: 'Thank you for your funding!',
    });
  })
);

// Webhook handler. app.js mounts this with express.raw() BEFORE the JSON parser.
export const stripeWebhookHandler = asyncHandler(async (req, res) => {
  if (!env.stripeWebhookSecret) {
    throw new ApiError(
      503,
      'Stripe webhook is not configured. Set STRIPE_WEBHOOK_SECRET in the server .env file.'
    );
  }

  let event;

  try {
    event = getStripe().webhooks.constructEvent(
      req.body,
      req.headers['stripe-signature'],
      env.stripeWebhookSecret
    );
  } catch (error) {
    throw new ApiError(
      400,
      `Webhook signature verification failed: ${error.message}`
    );
  }

  if (
    event.type === 'checkout.session.completed' &&
    event.data.object.payment_status === 'paid'
  ) {
    await recordFund(event.data.object);
  }

  return res.json({ received: true });
});
