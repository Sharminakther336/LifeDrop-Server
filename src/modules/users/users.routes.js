// User profile routes + public donor search.
//   GET   /api/users/me        (private) my profile
//   PATCH /api/users/me        (private) update my profile (not email/role/status)
//   GET   /api/donors/search   (public)  find active donors by blood group/area
import { Router } from 'express';
import { ObjectId } from 'mongodb';
import { getCollection } from '../../config/db.js';
import { requireAuth } from '../../middleware/auth.js';
import {
  ApiError,
  asyncHandler,
  escapeRegex,
  normalizeUser,
  optionalBloodGroup,
  optionalString,
  parsePagination,
  paginationMeta,
  requireString,
  sendSuccess,
} from '../../utils/http.js';

export const usersRouter = Router();
export const donorsRouter = Router();

usersRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => sendSuccess(res, normalizeUser(req.user))),
);

usersRouter.patch(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    // Only these fields may change here. Email, role and status are
    // intentionally ignored so users cannot promote/unblock themselves.
    const updates = {};
    if (body.name !== undefined) updates.name = requireString(body.name, 'name', { max: 120 });
    if (body.image !== undefined) updates.image = optionalString(body.image, 'image', { max: 1000 });
    if (body.bloodGroup !== undefined) updates.bloodGroup = optionalBloodGroup(body.bloodGroup);
    if (body.district !== undefined) updates.district = optionalString(body.district, 'district', { max: 120 });
    if (body.upazila !== undefined) updates.upazila = optionalString(body.upazila, 'upazila', { max: 120 });
    if (body.phone !== undefined) updates.phone = optionalString(body.phone, 'phone', { max: 30 });
    if (Object.keys(updates).length === 0) throw new ApiError(400, 'No valid profile fields to update.');
    updates.updatedAt = new Date();

    const users = await getCollection('user');
    if (req.user._id !== undefined && req.user._id !== null) {
      await users.updateOne({ _id: req.user._id }, { $set: updates });
    } else {
      // Token user without a document yet: create one so the profile is saved.
      const _id = ObjectId.isValid(req.user.id) ? new ObjectId(req.user.id) : req.user.id;
      await users.updateOne(
        { _id },
        {
          $set: updates,
          $setOnInsert: {
            name: req.user.name,
            email: req.user.email,
            role: 'donor',
            status: 'active',
            createdAt: new Date(),
          },
        },
        { upsert: true },
      );
    }

    const updated = { ...req.user, ...updates };
    return sendSuccess(res, normalizeUser(updated), { message: 'Profile updated successfully.' });
  }),
);

// Public donor search. Returns safe fields only (no email/phone) for privacy.
donorsRouter.get(
  '/search',
  asyncHandler(async (req, res) => {
    const { bloodGroup, district, upazila } = req.query;
    const filter = {
      status: { $ne: 'blocked' },
      bloodGroup: { $exists: true, $nin: ['', null] },
    };
    if (bloodGroup) filter.bloodGroup = optionalBloodGroup(bloodGroup);
    if (district) filter.district = { $regex: `^${escapeRegex(district.trim())}$`, $options: 'i' };
    if (upazila) filter.upazila = { $regex: `^${escapeRegex(upazila.trim())}$`, $options: 'i' };

    const pagination = parsePagination(req.query, 20);
    const users = await getCollection('user');
    const [docs, total] = await Promise.all([
      users.find(filter).sort({ name: 1 }).skip(pagination.skip).limit(pagination.limit).toArray(),
      users.countDocuments(filter),
    ]);

    const donors = docs.map((doc) => ({
      id: String(doc.id ?? doc._id),
      name: doc.name || '',
      image: doc.image || '',
      bloodGroup: doc.bloodGroup || '',
      district: doc.district || '',
      upazila: doc.upazila || '',
      role: doc.role || 'donor',
      status: doc.status || 'active',
    }));
    return sendSuccess(res, donors, { pagination: paginationMeta(pagination, total) });
  }),
);
