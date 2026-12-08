import bcrypt from 'bcryptjs';
import { connectDB, disconnectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { Admin } from '../models/Admin.js';

async function seedAdmin() {
  const email = (process.argv[2] || env.adminEmail).trim().toLowerCase();
  const password = process.argv[3] || env.adminPassword;

  if (!email || !password) {
    console.error('Usage: node src/scripts/seedAdmin.js <email> <password> (or set ADMIN_EMAIL & ADMIN_PASSWORD in .env)');
    process.exit(1);
  }

  if (password.length < 8) {
    console.error('Admin password must be at least 8 characters.');
    process.exit(1);
  }

  await connectDB();

  const existing = await Admin.findOne({ email });
  const passwordHash = await bcrypt.hash(password, 12);

  if (existing) {
    existing.passwordHash = passwordHash;
    await existing.save();
    console.log(`Updated admin credentials for ${email}`);
  } else {
    await Admin.create({ email, passwordHash });
    console.log(`Created admin account: ${email}`);
  }

  await disconnectDB();
}

seedAdmin().catch(async (err) => {
  console.error('Seed failed:', err);
  await disconnectDB();
  process.exit(1);
});
