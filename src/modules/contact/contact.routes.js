// Public contact form.
//   POST /api/contact  { name, email, subject?, message }
import { Router } from 'express';
import { getCollection } from '../../config/db.js';
import {
  asyncHandler,
  normalizeContact,
  optionalString,
  requireEmail,
  requireString,
  sendSuccess,
} from '../../utils/http.js';

export const contactRouter = Router();

contactRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const doc = {
      name: requireString(body.name, 'name', { max: 120 }),
      email: requireEmail(body.email),
      subject: optionalString(body.subject, 'subject', { max: 200 }),
      message: requireString(body.message, 'message', { max: 3000 }),
      status: 'unread',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const messages = await getCollection('contactMessages');
    const result = await messages.insertOne(doc);
    return sendSuccess(res, normalizeContact({ ...doc, _id: result.insertedId }), {
      status: 201,
      message: 'Message sent successfully. We will get back to you soon.',
    });
  }),
);
