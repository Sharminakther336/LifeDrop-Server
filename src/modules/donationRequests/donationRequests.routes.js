// Donation request routes.
//   GET    /api/donation-requests            public (pending only; admin/volunteer may filter by status)
//   GET    /api/donation-requests/my         private, my own requests
//   GET    /api/donation-requests/:id        private, any logged-in user
//   POST   /api/donation-requests            private, create (blocked users cannot)
//   PATCH  /api/donation-requests/:id        owner or admin edits fields
//   DELETE /api/donation-requests/:id        owner or admin
//   PATCH  /api/donation-requests/:id/status status change (rules below)
//   POST   /api/donation-requests/:id/donate volunteer to donate (pending only)
import { Router } from 'express';
import { getCollection } from '../../config/db.js';
import { optionalAuth, requireActive, requireAuth } from '../../middleware/auth.js';
import { REQUEST_STATUSES } from '../../utils/constants.js';
import {
  ApiError,
  asyncHandler,
  escapeRegex,
  findById,
  normalizeRequest,
  optionalBloodGroup,
  optionalString,
  parsePagination,
  paginationMeta,
  requireBloodGroup,
  requireString,
  sendSuccess,
} from '../../utils/http.js';

export const donationRequestsRouter = Router();
const COLLECTION = 'donationRequests';

const isOwner = (req, doc) =>
  String(doc.requesterId || '') === req.user.id ||
  (doc.requesterEmail && req.user.email && doc.requesterEmail.toLowerCase() === req.user.email.toLowerCase());

async function getRequestOr404(id) {
  const requests = await getCollection(COLLECTION);
  const doc = await findById(requests, id);
  if (!doc) throw new ApiError(404, 'Donation request not found.');
  return { requests, doc };
}

// Validate + collect the editable fields from a create/edit body.
function readRequestFields(body, { partial = false } = {}) {
  const fields = {};
  const text = (key, max) => {
    if (partial && body[key] === undefined) return;
    fields[key] = requireString(body[key], key, { max });
  };
  text('recipientName', 120);
  text('recipientDistrict', 120);
  text('recipientUpazila', 120);
  text('hospitalName', 200);
  text('fullAddress', 500);
  if (!partial || body.bloodGroup !== undefined) fields.bloodGroup = requireBloodGroup(body.bloodGroup);
  if (!partial || body.donationDate !== undefined) {
    const date = requireString(body.donationDate, 'donationDate', { max: 30 });
    if (Number.isNaN(Date.parse(date))) throw new ApiError(400, 'donationDate must be a valid date (YYYY-MM-DD).');
    fields.donationDate = date.slice(0, 10);
  }
  if (!partial || body.donationTime !== undefined) {
    const time = requireString(body.donationTime, 'donationTime', { max: 20 });
    if (!/^([01]\d|2[0-3]):[0-5]\d/.test(time)) throw new ApiError(400, 'donationTime must be in HH:mm format.');
    fields.donationTime = time.slice(0, 5);
  }
  if (body.requestMessage !== undefined) {
    fields.requestMessage = optionalString(body.requestMessage, 'requestMessage', { max: 2000 });
  } else if (!partial) {
    fields.requestMessage = '';
  }
  return fields;
}

// --- public list: pending requests only (admin/volunteer may see other statuses) ---
donationRequestsRouter.get(
  '/',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { status, bloodGroup, district, upazila, search, sort } = req.query;
    const filter = { status: 'pending' };

    const isStaff = req.user && ['admin', 'volunteer'].includes(req.user.role);
    if (isStaff && status) {
      if (status === 'all') delete filter.status;
      else if (REQUEST_STATUSES.includes(status)) filter.status = status;
      else throw new ApiError(400, `status must be one of: ${REQUEST_STATUSES.join(', ')}, all.`);
    }
    if (bloodGroup) filter.bloodGroup = optionalBloodGroup(bloodGroup);
    if (district) filter.recipientDistrict = { $regex: `^${escapeRegex(district.trim())}$`, $options: 'i' };
    if (upazila) filter.recipientUpazila = { $regex: `^${escapeRegex(upazila.trim())}$`, $options: 'i' };
    if (search) {
      const regex = { $regex: escapeRegex(search.trim()), $options: 'i' };
      filter.$or = [{ recipientName: regex }, { hospitalName: regex }, { recipientDistrict: regex }, { requestMessage: regex }];
    }

    const sortMap = {
      newest: { createdAt: -1 },
      oldest: { createdAt: 1 },
      date: { donationDate: 1, donationTime: 1 },
    };
    const pagination = parsePagination(req.query);
    const requests = await getCollection(COLLECTION);
    const [docs, total] = await Promise.all([
      requests.find(filter).sort(sortMap[sort] || sortMap.newest).skip(pagination.skip).limit(pagination.limit).toArray(),
      requests.countDocuments(filter),
    ]);
    return sendSuccess(res, docs.map(normalizeRequest), { pagination: paginationMeta(pagination, total) });
  }),
);

// --- my requests (must be declared before /:id) ---
donationRequestsRouter.get(
  '/my',
  requireAuth,
  asyncHandler(async (req, res) => {
    const filter = {
      $or: [{ requesterId: req.user.id }, ...(req.user.email ? [{ requesterEmail: req.user.email }] : [])],
    };
    const { status } = req.query;
    if (status && status !== 'all') {
      if (!REQUEST_STATUSES.includes(status)) {
        throw new ApiError(400, `status must be one of: ${REQUEST_STATUSES.join(', ')}, all.`);
      }
      filter.status = status;
    }
    const pagination = parsePagination(req.query);
    const requests = await getCollection(COLLECTION);
    const [docs, total] = await Promise.all([
      requests.find(filter).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit).toArray(),
      requests.countDocuments(filter),
    ]);
    return sendSuccess(res, docs.map(normalizeRequest), { pagination: paginationMeta(pagination, total) });
  }),
);

// --- details (private: any logged-in user) ---
donationRequestsRouter.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { doc } = await getRequestOr404(req.params.id);
    return sendSuccess(res, normalizeRequest(doc));
  }),
);

// --- create (requester info comes from the token/DB, never from the body) ---
donationRequestsRouter.post(
  '/',
  requireAuth,
  requireActive,
  asyncHandler(async (req, res) => {
    const fields = readRequestFields(req.body || {});
    const doc = {
      ...fields,
      requesterId: req.user.id,
      requesterName: req.user.name,
      requesterEmail: req.user.email,
      status: 'pending',
      donorId: null,
      donorName: null,
      donorEmail: null,
      respondedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const requests = await getCollection(COLLECTION);
    const result = await requests.insertOne(doc);
    return sendSuccess(res, normalizeRequest({ ...doc, _id: result.insertedId }), {
      status: 201,
      message: 'Donation request created successfully.',
    });
  }),
);

// --- edit fields (owner or admin; volunteers cannot edit others' requests) ---
donationRequestsRouter.patch(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { requests, doc } = await getRequestOr404(req.params.id);
    if (!isOwner(req, doc) && req.user.role !== 'admin') {
      throw new ApiError(403, 'Forbidden: only the requester or an admin can edit this request.');
    }
    // Status and requester fields are not editable here.
    const updates = { ...readRequestFields(req.body || {}, { partial: true }), updatedAt: new Date() };
    if (Object.keys(updates).length === 1) throw new ApiError(400, 'No valid fields to update.');
    await requests.updateOne({ _id: doc._id }, { $set: updates });
    return sendSuccess(res, normalizeRequest({ ...doc, ...updates }), { message: 'Donation request updated.' });
  }),
);

// --- delete (owner or admin) ---
donationRequestsRouter.delete(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { requests, doc } = await getRequestOr404(req.params.id);
    if (!isOwner(req, doc) && req.user.role !== 'admin') {
      throw new ApiError(403, 'Forbidden: only the requester or an admin can delete this request.');
    }
    await requests.deleteOne({ _id: doc._id });
    return sendSuccess(res, { id: String(doc._id) }, { message: 'Donation request deleted.' });
  }),
);

// --- status change ---
// Admin/volunteer: pending -> inprogress/done/canceled,
//                  inprogress -> done/canceled/pending,
//                  done/canceled -> pending (re-open).
// Owner (donor role): only inprogress -> done/canceled.
const STAFF_TRANSITIONS = {
  pending: ['inprogress', 'done', 'canceled'],
  inprogress: ['done', 'canceled', 'pending'],
  done: ['pending'],
  canceled: ['pending'],
};

donationRequestsRouter.patch(
  '/:id/status',
  requireAuth,
  asyncHandler(async (req, res) => {
    const nextStatus = requireString(req.body?.status, 'status', { max: 20 });
    if (!REQUEST_STATUSES.includes(nextStatus)) {
      throw new ApiError(400, `status must be one of: ${REQUEST_STATUSES.join(', ')}.`);
    }
    const { requests, doc } = await getRequestOr404(req.params.id);
    const current = doc.status || 'pending';
    if (nextStatus === current) throw new ApiError(400, `Request is already ${current}.`);

    const isStaff = ['admin', 'volunteer'].includes(req.user.role);
    if (isStaff) {
      if (!STAFF_TRANSITIONS[current]?.includes(nextStatus)) {
        throw new ApiError(400, `Cannot change status from ${current} to ${nextStatus}.`);
      }
    } else if (isOwner(req, doc)) {
      if (!(current === 'inprogress' && ['done', 'canceled'].includes(nextStatus))) {
        throw new ApiError(403, 'Forbidden: you can only mark your in-progress request as done or canceled.');
      }
    } else {
      throw new ApiError(403, 'Forbidden: you cannot change the status of this request.');
    }

    const updates = { status: nextStatus, updatedAt: new Date() };
    if (nextStatus === 'pending') {
      // Re-opening clears the previous donor so someone new can respond.
      updates.donorId = null;
      updates.donorName = null;
      updates.donorEmail = null;
      updates.respondedAt = null;
    }
    await requests.updateOne({ _id: doc._id }, { $set: updates });
    return sendSuccess(res, normalizeRequest({ ...doc, ...updates }), { message: `Status updated to ${nextStatus}.` });
  }),
);

// --- donate: respond to a pending request ---
donationRequestsRouter.post(
  '/:id/donate',
  requireAuth,
  requireActive,
  asyncHandler(async (req, res) => {
    const { requests, doc } = await getRequestOr404(req.params.id);
    if (isOwner(req, doc)) throw new ApiError(400, 'You cannot donate to your own request.');
    if ((doc.status || 'pending') !== 'pending') {
      throw new ApiError(400, 'This request is no longer pending, so it cannot accept a donor.');
    }
    const updates = {
      status: 'inprogress',
      donorId: req.user.id,
      donorName: req.user.name,
      donorEmail: req.user.email,
      respondedAt: new Date(),
      updatedAt: new Date(),
    };
    // The status condition in the filter prevents two donors racing.
    const result = await requests.updateOne({ _id: doc._id, status: 'pending' }, { $set: updates });
    if (result.modifiedCount === 0) throw new ApiError(409, 'Another donor just responded to this request.');
    return sendSuccess(res, normalizeRequest({ ...doc, ...updates }), {
      message: 'Thank you! You are now the donor for this request.',
    });
  }),
);
