// Authentication for the Express API.
//
// BetterAuth runs inside the Next.js client and issues JWTs (JWT plugin).
// This server only VERIFIES those tokens: it fetches the public keys from
// ${CLIENT_URL}/api/auth/jwks and checks signature + issuer + audience
// with the `jose` library. Role/status are then read fresh from MongoDB,
// so an admin blocking a user takes effect immediately.
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { env } from '../config/env.js';
import { getCollection } from '../config/db.js';
import { ApiError, asyncHandler, findById, normalizeUser } from '../utils/http.js';

let jwks = null;
function getJwks() {
  if (!jwks) jwks = createRemoteJWKSet(new URL(`${env.clientUrl}/api/auth/jwks`));
  return jwks;
}

function getBearerToken(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

// Verify the token and load the fresh user profile from the `user` collection.
async function authenticate(req) {
  const token = getBearerToken(req);
  if (!token) throw new ApiError(401, 'Unauthorized: missing Bearer token.');

  let payload;
  try {
    ({ payload } = await jwtVerify(token, getJwks(), {
      issuer: [env.clientUrl, `${env.clientUrl}/`],
      audience: [env.clientUrl, `${env.clientUrl}/`],
    }));
  } catch {
    throw new ApiError(401, 'Unauthorized: invalid or expired token.');
  }

  const userId = payload.sub;
  if (!userId) throw new ApiError(401, 'Unauthorized: token has no user id.');

  // Fresh profile from MongoDB (same database BetterAuth uses).
  const users = await getCollection('user');
  const dbUser = await findById(users, userId);

  // Fall back to token claims if the document is not found for some reason.
  const merged = {
    _id: dbUser?._id,
    id: userId,
    name: dbUser?.name ?? payload.name ?? '',
    email: dbUser?.email ?? payload.email ?? '',
    image: dbUser?.image ?? payload.image ?? '',
    role: dbUser?.role ?? payload.role ?? 'donor',
    status: dbUser?.status ?? payload.status ?? 'active',
    bloodGroup: dbUser?.bloodGroup ?? payload.bloodGroup ?? '',
    district: dbUser?.district ?? payload.district ?? '',
    upazila: dbUser?.upazila ?? payload.upazila ?? '',
    phone: dbUser?.phone ?? payload.phone ?? '',
    createdAt: dbUser?.createdAt ?? null,
  };

  req.auth = payload;
  req.user = { ...normalizeUser(merged), _id: merged._id };
  return req.user;
}

// Private routes: a valid token is required.
export const requireAuth = asyncHandler(async (req, res, next) => {
  await authenticate(req);
  next();
});

// Public routes that behave differently for logged-in admins/volunteers.
// A missing/invalid token simply means "anonymous" here.
export const optionalAuth = asyncHandler(async (req, res, next) => {
  if (getBearerToken(req)) {
    try {
      await authenticate(req);
    } catch {
      req.user = null;
    }
  }
  next();
});

// Role guard, e.g. requireRole('admin') or requireRole('admin', 'volunteer').
export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return next(new ApiError(401, 'Unauthorized: missing Bearer token.'));
  if (!roles.includes(req.user.role)) {
    return next(new ApiError(403, 'Forbidden: you do not have permission for this action.'));
  }
  return next();
};

// Blocked users cannot create donation requests or donate.
export const requireActive = (req, res, next) => {
  if (!req.user) return next(new ApiError(401, 'Unauthorized: missing Bearer token.'));
  if (req.user.status === 'blocked') {
    return next(new ApiError(403, 'Forbidden: your account is blocked. Please contact the admin.'));
  }
  return next();
};
