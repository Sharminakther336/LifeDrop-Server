// Small helpers shared by every route: errors, success responses,
// pagination, validation, and turning MongoDB documents into safe API shapes.
import { ObjectId } from 'mongodb';
import { BLOOD_GROUPS } from './constants.js';

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Wraps an async handler so thrown errors reach the error middleware.
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Standard success shape: { success: true, data, message?, pagination? }
export function sendSuccess(res, data, { status = 200, message, pagination } = {}) {
  const body = { success: true, data };
  if (message) body.message = message;
  if (pagination) body.pagination = pagination;
  return res.status(status).json(body);
}

export function parsePagination(query, defaultLimit = 10) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}

export function paginationMeta({ page, limit }, total) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 };
}

// --- validation helpers (throw ApiError with a clear message) ---

export function requireString(value, field, { min = 1, max = 500 } = {}) {
  if (typeof value !== 'string' || value.trim().length < min) {
    throw new ApiError(400, `${field} is required.`);
  }
  if (value.trim().length > max) throw new ApiError(400, `${field} is too long (max ${max} characters).`);
  return value.trim();
}

export function optionalString(value, field, { max = 500 } = {}) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string') throw new ApiError(400, `${field} must be text.`);
  if (value.trim().length > max) throw new ApiError(400, `${field} is too long (max ${max} characters).`);
  return value.trim();
}

export function requireEmail(value, field = 'email') {
  const email = requireString(value, field, { max: 200 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, `${field} must be a valid email address.`);
  return email;
}

export function requireBloodGroup(value, field = 'bloodGroup') {
  const group = requireString(value, field, { max: 3 }).toUpperCase();
  if (!BLOOD_GROUPS.includes(group)) {
    throw new ApiError(400, `${field} must be one of: ${BLOOD_GROUPS.join(', ')}.`);
  }
  return group;
}

export function optionalBloodGroup(value, field = 'bloodGroup') {
  if (value === undefined || value === null || value === '') return '';
  return requireBloodGroup(value, field);
}

// Escape user search text before putting it inside a MongoDB regex.
export const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// --- document normalizers (never leak internal fields) ---

const toIso = (value) => (value instanceof Date ? value.toISOString() : value || null);

export function normalizeUser(doc) {
  if (!doc) return null;
  return {
    id: String(doc.id ?? doc._id ?? ''),
    name: doc.name || '',
    email: doc.email || '',
    image: doc.image || '',
    role: doc.role || 'donor',
    status: doc.status || 'active',
    bloodGroup: doc.bloodGroup || '',
    district: doc.district || '',
    upazila: doc.upazila || '',
    phone: doc.phone || '',
    createdAt: toIso(doc.createdAt),
  };
}

export function normalizeRequest(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    requesterId: doc.requesterId ? String(doc.requesterId) : '',
    requesterName: doc.requesterName || '',
    requesterEmail: doc.requesterEmail || '',
    recipientName: doc.recipientName || '',
    recipientDistrict: doc.recipientDistrict || '',
    recipientUpazila: doc.recipientUpazila || '',
    hospitalName: doc.hospitalName || '',
    fullAddress: doc.fullAddress || '',
    bloodGroup: doc.bloodGroup || '',
    donationDate: doc.donationDate || '',
    donationTime: doc.donationTime || '',
    requestMessage: doc.requestMessage || '',
    status: doc.status || 'pending',
    donorId: doc.donorId ? String(doc.donorId) : null,
    donorName: doc.donorName || null,
    donorEmail: doc.donorEmail || null,
    respondedAt: toIso(doc.respondedAt),
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
  };
}

export function normalizeFund(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    userId: doc.userId ? String(doc.userId) : '',
    name: doc.name || '',
    email: doc.email || '',
    amount: Number(doc.amount) || 0,
    currency: doc.currency || 'usd',
    stripeSessionId: doc.stripeSessionId || '',
    paymentStatus: doc.paymentStatus || 'paid',
    createdAt: toIso(doc.createdAt),
  };
}

export function normalizeContact(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    name: doc.name || '',
    email: doc.email || '',
    subject: doc.subject || '',
    message: doc.message || '',
    status: doc.status || 'unread',
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
  };
}

// Find a document whose _id may be an ObjectId or a plain string
// (BetterAuth ids can be either depending on adapter settings).
export async function findById(collection, id) {
  if (ObjectId.isValid(id)) {
    const byObjectId = await collection.findOne({ _id: new ObjectId(id) });
    if (byObjectId) return byObjectId;
  }
  const byString = await collection.findOne({ _id: String(id) });
  if (byString) return byString;
  return collection.findOne({ id: String(id) });
}
