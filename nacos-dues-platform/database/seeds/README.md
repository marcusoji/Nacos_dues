Seed data lives in `backend/prisma/seed.ts`, not here — it's written in
TypeScript so it can reuse the same password-hashing and permission-catalog
code the application itself uses, rather than duplicating that logic in raw
SQL. Run it with `npm run seed` from `backend/`.

This folder is kept as the structural home for any future *raw SQL* seed
fixtures (e.g. a large anonymized sample dataset for load-testing) that
wouldn't benefit from going through Prisma.
