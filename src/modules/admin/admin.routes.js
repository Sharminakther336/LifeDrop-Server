// Admin / volunteer routes.
//   GET    /api/admin/stats                  admin + volunteer
//   GET    /api/admin/users                  admin only
//   PATCH  /api/admin/users/:id              admin only { role?, status? }
//   GET    /api/admin/contact-messages       admin only
//   PATCH  /api/admin/contact-messages/:id   admin only { status }
//   DELETE /api/admin/contact-messages/:id   admin only
import { Router } from 'express';
import { getCollection } from '../../config/db.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { BLOOD_GROUPS, CONTACT_STATUSES, REQUEST_STATUSES, ROLES, USER_STATUSES } from '../../utils/constants.js';
import {
  ApiError,
  asyncHandler,
  escapeRegex,
  findById,
  normalizeContact,
  normalizeRequest,
  normalizeUser,
  parsePagination,
  paginationMeta,
  sendSuccess,
} from '../../utils/http.js';

export const adminRouter = Router();

// All admin routes need a logged-in user; each route adds its role guard.
adminRouter.use(requireAuth);

const dayKey = (date) => date.toISOString().slice(0, 10);
const monthKey = (date) => date.toISOString().slice(0, 7);

adminRouter.get(
  '/stats',
  requireRole('admin', 'volunteer'),
  asyncHandler(async (req, res) => {
    const [users, requests, funds] = await Promise.all([
      getCollection('user'),
      getCollection('donationRequests'),
      getCollection('funds'),
    ]);

    const now = new Date();
    const fourteenDaysAgo = new Date(now);
    fourteenDaysAgo.setUTCDate(fourteenDaysAgo.getUTCDate() - 13);
    fourteenDaysAgo.setUTCHours(0, 0, 0, 0);
    const sixMonthsAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));

    const [totalUsers, totalRequests, fundingTotals, byStatus, byBloodGroup, recentDocs, chartDocs, monthlyDocs] =
      await Promise.all([
        users.countDocuments({}),
        requests.countDocuments({}),
        funds.aggregate([{ $group: { _id: null, total: { $sum: '$amount' } } }]).toArray(),
        requests.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]).toArray(),
        requests.aggregate([{ $group: { _id: '$bloodGroup', count: { $sum: 1 } } }]).toArray(),
        requests.find({}).sort({ createdAt: -1 }).limit(5).toArray(),
        requests.find({ createdAt: { $gte: fourteenDaysAgo } }, { projection: { createdAt: 1 } }).toArray(),
        requests.find({ createdAt: { $gte: sixMonthsAgo } }, { projection: { createdAt: 1 } }).toArray(),
      ]);

    const requestsByStatus = Object.fromEntries(REQUEST_STATUSES.map((s) => [s, 0]));
    for (const row of byStatus) if (row._id in requestsByStatus) requestsByStatus[row._id] = row.count;

    const requestsByBloodGroup = Object.fromEntries(BLOOD_GROUPS.map((g) => [g, 0]));
    for (const row of byBloodGroup) if (row._id in requestsByBloodGroup) requestsByBloodGroup[row._id] = row.count;

    // Last 14 days, including days with zero requests (for charts).
    const chartData = [];
    for (let i = 13; i >= 0; i -= 1) {
      const day = new Date(now);
      day.setUTCDate(day.getUTCDate() - i);
      chartData.push({ date: dayKey(day), requests: 0 });
    }
    const chartIndex = new Map(chartData.map((entry) => [entry.date, entry]));
    for (const doc of chartDocs) {
      const entry = doc.createdAt && chartIndex.get(dayKey(new Date(doc.createdAt)));
      if (entry) entry.requests += 1;
    }

    // Last 6 months, including empty months.
    const monthlyData = [];
    for (let i = 5; i >= 0; i -= 1) {
      const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      monthlyData.push({ month: monthKey(month), requests: 0 });
    }
    const monthIndex = new Map(monthlyData.map((entry) => [entry.month, entry]));
    for (const doc of monthlyDocs) {
      const entry = doc.createdAt && monthIndex.get(monthKey(new Date(doc.createdAt)));
      if (entry) entry.requests += 1;
    }

    return sendSuccess(res, {
      totalUsers,
      totalFunding: fundingTotals[0]?.total || 0,
      totalRequests,
      pendingRequests: requestsByStatus.pending,
      completedRequests: requestsByStatus.done,
      requestsByStatus,
      requestsByBloodGroup,
      chartData,
      monthlyData,
      recentRequests: recentDocs.map(normalizeRequest),
    });
  }),
);

adminRouter.get(
  '/users',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { status, role, search } = req.query;
    const filter = {};
    if (status && status !== 'all') {
      if (!USER_STATUSES.includes(status)) throw new ApiError(400, `status must be one of: ${USER_STATUSES.join(', ')}, all.`);
      filter.status = status;
    }
    if (role && role !== 'all') {
      if (!ROLES.includes(role)) throw new ApiError(400, `role must be one of: ${ROLES.join(', ')}, all.`);
      filter.role = role;
    }
    if (search) {
      const regex = { $regex: escapeRegex(search.trim()), $options: 'i' };
      filter.$or = [{ name: regex }, { email: regex }];
    }
    const pagination = parsePagination(req.query);
    const users = await getCollection('user');
    const [docs, total] = await Promise.all([
      users.find(filter).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit).toArray(),
      users.countDocuments(filter),
    ]);
    return sendSuccess(res, docs.map(normalizeUser), { pagination: paginationMeta(pagination, total) });
  }),
);

adminRouter.patch(
  '/users/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { role, status } = req.body || {};
    const updates = {};
    if (role !== undefined) {
      if (!ROLES.includes(role)) throw new ApiError(400, `role must be one of: ${ROLES.join(', ')}.`);
      updates.role = role;
    }
    if (status !== undefined) {
      if (!USER_STATUSES.includes(status)) throw new ApiError(400, `status must be one of: ${USER_STATUSES.join(', ')}.`);
      updates.status = status;
    }
    if (Object.keys(updates).length === 0) throw new ApiError(400, 'Provide role and/or status to update.');

    // An admin must not demote or block themselves (would lock everyone out).
    if (String(req.params.id) === req.user.id && (updates.role !== undefined && updates.role !== 'admin' || updates.status === 'blocked')) {
      throw new ApiError(403, 'Forbidden: you cannot demote or block your own admin account.');
    }

    const users = await getCollection('user');
    const target = await findById(users, req.params.id);
    if (!target) throw new ApiError(404, 'User not found.');
    updates.updatedAt = new Date();
    await users.updateOne({ _id: target._id }, { $set: updates });
    return sendSuccess(res, normalizeUser({ ...target, ...updates }), { message: 'User updated successfully.' });
  }),
);

adminRouter.get(
  '/contact-messages',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const filter = {};
    const { status } = req.query;
    if (status && status !== 'all') {
      if (!CONTACT_STATUSES.includes(status)) {
        throw new ApiError(400, `status must be one of: ${CONTACT_STATUSES.join(', ')}, all.`);
      }
      filter.status = status;
    }
    const pagination = parsePagination(req.query);
    const messages = await getCollection('contactMessages');
    const [docs, total] = await Promise.all([
      messages.find(filter).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit).toArray(),
      messages.countDocuments(filter),
    ]);
    return sendSuccess(res, docs.map(normalizeContact), { pagination: paginationMeta(pagination, total) });
  }),
);

adminRouter.patch(
  '/contact-messages/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { status } = req.body || {};
    if (!CONTACT_STATUSES.includes(status)) {
      throw new ApiError(400, `status must be one of: ${CONTACT_STATUSES.join(', ')}.`);
    }
    const messages = await getCollection('contactMessages');
    const doc = await findById(messages, req.params.id);
    if (!doc) throw new ApiError(404, 'Contact message not found.');
    const updates = { status, updatedAt: new Date() };
    await messages.updateOne({ _id: doc._id }, { $set: updates });
    return sendSuccess(res, normalizeContact({ ...doc, ...updates }), { message: 'Message status updated.' });
  }),
);

adminRouter.delete(
  '/contact-messages/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const messages = await getCollection('contactMessages');
    const doc = await findById(messages, req.params.id);
    if (!doc) throw new ApiError(404, 'Contact message not found.');
    await messages.deleteOne({ _id: doc._id });
    return sendSuccess(res, { id: String(doc._id) }, { message: 'Contact message deleted.' });
  }),
);
