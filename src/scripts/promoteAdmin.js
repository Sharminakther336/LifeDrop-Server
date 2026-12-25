// Make an existing registered user an admin.
// Usage: npm run promote-admin -- user@example.com
// (Register the user in the client first, then run this once.)
import { closeDb, getCollection } from '../config/db.js';

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error('Usage: npm run promote-admin -- user@example.com');
  process.exit(1);
}

try {
  const users = await getCollection('user');
  const result = await users.updateOne(
    { email },
    { $set: { role: 'admin', status: 'active', updatedAt: new Date() } },
  );
  if (result.matchedCount === 0) {
    console.error(`No user found with email ${email}. Register in the client first, then run this again.`);
    process.exitCode = 1;
  } else {
    console.log(`${email} is now an admin (role=admin, status=active). Log out and log in again to refresh the session.`);
  }
} catch (error) {
  console.error('Failed:', error.message);
  process.exitCode = 1;
} finally {
  await closeDb();
}
