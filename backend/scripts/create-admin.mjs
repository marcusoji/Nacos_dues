// Usage: node scripts/create-admin.mjs email "Full Name" TempPassword > admin.sql
import { randomBytes, scryptSync } from 'node:crypto';
const [email, name, pass] = process.argv.slice(2);
if (!pass || pass.length < 12) throw new Error('Give email, name and a password of 12+ characters');
const salt = randomBytes(16).toString('hex');
const hash = `${salt}:${scryptSync(pass, salt, 32, { N: 16384, r: 8, p: 1 }).toString('hex')}`;
const q = (v) => `'${v.replaceAll("'", "''")}'`;
console.log(`INSERT INTO users(role,full_name,email,password_hash,must_change_password) VALUES('SUPER_ADMIN',${q(name)},${q(email.toLowerCase())},${q(hash)},1);`);
