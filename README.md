# NACOS Dues

Needs Node 22. One Worker per environment serves the React app and the API.

## Local
    cd frontend && npm install && cd ../backend && npm install
    cp .dev.vars.example .dev.vars
    npm run db:local
    npm run dev                      # API on :8787
    cd ../frontend && npm run dev    # app on :5173

## Dev and production (run in backend/, once per environment)
    npx wrangler d1 create nacos-dev                      # and nacos-prod; put the IDs in wrangler.jsonc
    npx wrangler r2 bucket create nacos-tellers-dev       # and -prod
    npx wrangler secret put RESEND_API_KEY --env dev      # also PAYSTACK_SECRET_KEY; repeat for production
    npm run db:dev                                        # or db:prod
    npm run deploy:dev                                    # or deploy:prod
    node scripts/create-admin.mjs you@example.com "Your Name" 'ChangeMe-please-2027' > admin.sql
    npx wrangler d1 execute DB --env dev --remote --file admin.sql && rm admin.sql

Set APP_URL and MAIL_FROM in wrangler.jsonc to your real addresses first.

In Paystack, set the webhook to https://YOUR-ADDRESS/api/v1/webhooks/paystack (test keys for dev, live for production).

## Built (API)
Sign-in, sessions and promotion, payout accounts, dues, direct president approval, student dues, extension, checkout, webhook and recheck, receipts and verification, teller requests, old-due, profile and maintenance-fee requests. Also departments, contact settings, administrators, due edits, account retirement, reports with CSV export, reconciliation, audit and security events. App: sign-in screens only.

## Connected screens
Sign-in, student dashboard, profile, receipt, bank teller, receipt verification and all admin pages.

## Not done
- Test print layout for receipts and reports in a real browser
- Backend typecheck and tests pass. Frontend production build passes. Test payment flows in dev with Paystack test keys.

## Each new session
1. Keep two active super admins at all times.
2. Invite the officers, one per role and scope, with a temporary password. A departmental proposal goes to the departmental president first, then the faculty president; a faculty-wide proposal goes straight to the faculty president. There is no second-officer approval.
3. Deactivate the outgoing officers.
4. Add the new session, then make it current once. This moves students up a level and cannot be undone.
