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

## Handing over to the next administration

Use each officer’s official institutional mailbox, not a personal address. Keep one account per officer; do not share a login or password. A role alias such as `president@...` can forward to the current officer, but the account email should be the officer’s own official address and should have two-factor authentication.

1. Create the incoming officers in **Administrators** before the outgoing officers leave. Assign the role and department scope, and use the incoming officer's official mailbox.
2. Have each incoming officer sign in, change the temporary password and set up two-factor authentication.
3. Add the incoming super admin from an existing super-admin account. Confirm that at least two active super admins can sign in before deactivating anyone.
4. Deactivate the outgoing accounts from **Administrators**. Deactivation signs them out immediately. Do not delete the old accounts; keep them for the audit trail.
5. Hand over operational secrets separately: Paystack keys, Resend key and sender domain, Cloudflare account, D1 backups, domain renewal and the password manager. Rotate keys that the outgoing officer could read.
6. Print or export the audit log and a final reconciliation report for the handover file.
7. Keep the outgoing officers available for a short overlap. The audit log records every approval and profile change, so the incoming team can trace decisions.

An administrator can edit their own name, official email and phone number in **Settings → Your profile**. Changing the email requires the current password. A super admin can edit every administrator profile; the faculty president can edit every administrator profile except a super admin’s. Only a super admin can edit another super admin.

## Each new session
1. Keep two active super admins at all times.
2. Invite the officers, one per role and scope, with a temporary password. A departmental proposal goes to the departmental president first, then the faculty president; a faculty-wide proposal goes straight to the faculty president. There is no second-officer approval.
3. Deactivate the outgoing officers.
4. Add the new session, then make it current once. This moves students up a level and cannot be undone.
