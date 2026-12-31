# NACOS Dues

## System Design

Departmental dues, approvals, payments and records.

**Design for review · 28 December 2026**

This document describes the rules the server enforces and the behaviour staff and students see. It is written as one current design: edit the relevant topic when a rule changes, rather than keeping separate change pages.

## Contents

1. Purpose and core rules
2. How the records fit together
3. Accounts, login and identity
4. Roles and scope
5. Approvals and rejections
6. Dues and payout accounts
7. Sessions, levels, graduation and deferment
8. Payments, receipts and deadlines
9. Maintenance fee and pricing
10. Student records
11. Notifications and decision notes
12. Reports, reconciliation and audit
13. Security, privacy and error handling
14. Platform, environments and running costs
15. Current implementation and verification
16. Risks and open questions
17. Glossary

## 1. Purpose and core rules

NACOS Dues manages departmental and faculty dues, the approvals that publish them, and the payment records that follow. It is designed for a faculty with several departments, several officer roles and a small administrative team.

The main rules are:

- Every due points to exactly one payout account. Several dues may share an account.
- One checkout pays one due. Money for different accounts never mixes.
- The server decides who can see a due, what it costs and where the money goes.
- Money records are never deleted. Dues and accounts are deactivated or retired instead.
- A student sees a due only when it is active, belongs to the current session, and matches the student's department and level. The same check runs again at checkout.
- A due is paid in full. There are no instalments.
- Every change that affects money, access or a student's record is audited with who, when, the old value and the new value.
- A person cannot approve their own request, and a proposer cannot vote again at a later stage on the same item.

## 2. How the records fit together

| Record | Links to | Rule |
| --- | --- | --- |
| Student | One department, one level and one level session | These decide which dues appear and which session the student belongs to |
| Admin | One role and one scope | The role and department scope decide what the admin can do and see |
| Due | One session, one payout account, all or selected departments, selected levels | Many dues may share an account |
| Obligation | One student and one due | Created when a due becomes payable, or when an old due request is approved |
| Payment | One student, one due and one account | Keeps a snapshot of the due amount, maintenance fee, Paystack fee, accounting date and accounting session |
| Receipt | One successful payment | Never issued for a pending payment. A cancelled receipt stays in the record |
| Teller request | One obligation | Holds the bank details, teller number, paid-on date, amount and photo |
| Approval | One due, account, due edit or retirement | Stores the stage, the decision and the reason where a reason applies |
| Audit entry | One admin and one action | Cannot be edited or deleted |
| Notification | One user | Shows pending work and recent decisions. Pending work cannot be dismissed by marking updates as read |

## 3. Accounts, login and identity

### Registration and login

- Students register themselves with full name, matric number, department, level, email, phone number and password. The matric number is optional only at 100 level.
- Students log in with a matric number or email address and password. Admins log in with email and password.
- From 200 level, a student without a matric number must add it before paying a due or submitting a teller. Adding it for the first time needs no approval. Changing it later needs the super admin.
- The super admin creates admin accounts with a temporary password. The temporary password must be changed at first login.
- Email is used only for forgotten passwords. There is no Google sign-in.
- Admins may set up two-factor authentication with an authenticator app. A super admin can reset another admin's two-factor setup. A faculty president can reset a non-super-admin. An admin cannot reset their own two-factor setup through the admin screen.

### Identity normalisation

Identity fields are normalised so the same person is not treated as two records:

| Field | Shown as | Stored as | Lookup |
| --- | --- | --- | --- |
| Matric number | Uppercase | Uppercase | `upper(matric)` |
| Email | Lowercase | Lowercase | `lower(email)` |
| Student login | Either format | Normalised email or matric | Lowercase email or uppercase matric |
| Legacy due name | Sentence case | Sentence case | Case-insensitive duplicate check |

Matric numbers and emails must be unique. Migration `0018_identity_case` stores emails in lowercase, matrics in uppercase and adds expression indexes that enforce the rule. Duplicate registration or duplicate profile changes return a friendly conflict message.

### Admin settings

| Screen | What can be edited |
| --- | --- |
| Your profile | Your full name, official email and phone number. Changing the email needs your current password |
| Account security | Your password and two-factor setup |
| General | Association name, contact phone numbers and support email |
| Departments | Add, rename and deactivate |
| Sessions | Add a session and set the current session |
| Dues | Name, amount, session, departments, levels, deadline, account and active status |
| Payout accounts | Label, bank, account number and status |
| Fees | Maintenance fee and Paystack rate |
| Admins and roles | Invite, assign role and scope, edit another admin profile, deactivate and reset two-factor |

### Administrator profiles

- Every administrator edits their own name, official email and phone number in **Settings → Your profile**. An email change needs the current password.
- A super admin edits any administrator profile, including another super admin.
- The faculty president edits any administrator profile except a super admin. Only a super admin can edit another super admin.
- The **Administrators** page has **Edit profile** on every row the signed-in admin may edit. The role and scope controls remain separate.
- Email addresses stay unique. Every change is audited as `ADMIN_PROFILE_UPDATED` with the target and new values.

### Settings page layout

- The first three cards are **Your profile**, **Account security** and **Maintenance fee**.
- Profile and security sit side by side on desktop. Maintenance fee spans the full content width so the fee summary and proposal form stay on one line.
- Below 900px the cards become one column. The maintenance fee summary and form stack, and buttons stretch to the card width.
- Request queues follow below. Each request card keeps its own search and pager.
- **Contact details** uses one row per value, with an **Edit** button instead of three permanent save forms. Each row states where the value appears, and a footer preview shows the public result before an admin leaves the page.
- **Association name**, **contact phone numbers** and **support email** appear in the public footer on the landing page, public pages and receipt verification footer. Saving a field refreshes the preview and the public footer.
- **Contact details** and **Departments** sit side by side above 1430px. The editor grid becomes one column below 1430px, so the department table never has to compress its actions.
- All admin pages use the mobile card treatment for tables. A 390px-wide check found no horizontal page overflow on the dashboard, students, dues and sessions, transactions, report, audit logs, administrators, bank payments, settings, reconciliation, security and verify-receipt pages.

### Administration handover

- Use each officer's official institutional mailbox, not a personal address. Keep one account per officer and do not share a login or password. A role alias may forward to the current officer.
- Create incoming accounts before the outgoing team leaves, assign role and scope, and have each officer change the temporary password and set up two-factor authentication.
- Add the incoming super admin from an existing super-admin account. Confirm at least two active super admins can sign in before deactivating anyone.
- Deactivate outgoing accounts instead of deleting them. Deactivation ends their sessions and keeps the audit trail.
- Hand over Paystack, Resend, Cloudflare, D1 backups, the domain and the password manager separately. Rotate secrets the outgoing officer could read.
- The system does not transfer mailbox ownership or rotate provider secrets automatically. Those remain IT handover tasks.


## 4. Roles and scope

The server enforces every rule. Hiding a link is not protection: a direct API call still returns `403` when the role or scope is wrong.

### Roles

| Action | Super admin | Faculty president | Dept president | Treasurer | Fin. secretary | Dept advisor | Faculty advisor |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Dues | All | All | Own + faculty | Assigned only | Assigned only | Own + faculty | All |
| Payment totals | All | All | Own + faculty | Assigned | Assigned | Own + faculty | All |
| Transactions | All | All | Own | Assigned | Assigned | No | All |
| Create or edit dues | Propose | Final | First (own department) | Propose | Propose | No | No |
| Payout accounts | No | Final | First (own department) | Propose | Propose | No | No |
| Check pending | Yes | No | No | Yes | Yes | No | No |
| Reconcile | Yes | No | No | Yes | Yes | No | No |
| Maintenance fee | Propose | Approve | No | No | No | No | No |
| Student records | Yes | Yes | No | No | No | No | No |
| Admin profiles | All | All except super admins | No | No | No | No | No |
| Admins and roles | Yes | Yes* | No | No | No | No | Read only |
| Settings | Own + system | Own + system | Own only | Own only | Own only | Own only | Own only |

\* The faculty president cannot change, deactivate, reset two-factor for, or edit the profile of a super-admin row. Only a super admin can edit another super admin.

A treasurer or financial secretary may propose dues and accounts. Any item that involves departments goes to the relevant departmental president first, then to the faculty president for final approval. A faculty-wide item goes straight to the faculty president. There is no separate officer stage between the proposer and the first president. Nobody approves their own proposal, and the faculty president needs no further permission.

### Navigation by role

| Section | Visible to |
| --- | --- |
| Dashboard, Students, Dues and Sessions, Reports, Settings | All admins, in scope |
| Transactions | Super admin, faculty president, departmental president, treasurer, financial secretary, faculty advisor |
| Reconciliation | Super admin, treasurer, financial secretary |
| Bank Payments | Super admin, faculty president, departmental president, treasurer, financial secretary, faculty advisor |
| Audit Logs | Super admin, faculty president, faculty advisor |
| Administrators | Super admin, faculty president, faculty advisor (read-only for the advisor) |
| Security | Super admin only |

### Scope rules

- A departmental role may hold one or more departments. It never sees another department's records.
- Departmental presidents and departmental advisors can view their own departments plus faculty-wide items.
- A faculty treasurer or faculty financial secretary handles faculty dues and faculty payout accounts only.
- A departmental treasurer or departmental financial secretary handles only the departments assigned to them.
- Faculty roles and the super admin work across the whole faculty and have no department.
- A single due may target several departments. That merged due goes to a departmental president in one of those departments first, then to the faculty president for final approval.
- Only a super admin can add, edit, deactivate or reset two-factor for another super admin. The faculty president cannot change, deactivate or remove a super-admin row.
- A faculty president can add and edit administrators. The role picker does not offer super admin to the faculty president.
- A faculty advisor has a read-only view of administrators, dues, transactions and audit logs. The advisor has no add, role-picker, two-factor-reset or deactivate controls.

## 5. Approvals and rejections

### Approval chains

| Item | Approval path |
| --- | --- |
| Faculty-wide due | Proposing officer → faculty president |
| Departmental due | Proposing officer → departmental president in the due → faculty president |
| Merged due | Proposing officer → departmental president in an included department → faculty president |
| Faculty-wide payout account | Proposing officer → faculty president |
| Departmental payout account | Proposing officer → departmental president in the account department → faculty president |
| Account retirement | Same path as the account: departmental first, then faculty; faculty-wide goes straight to faculty |
| Due edit | Same path as the due being edited |
| Maintenance override on a due | Super admin proposes → faculty president approves |
| Maintenance fee setting | Super admin proposes → faculty president approves |
| Session label | Faculty president edits immediately. A super admin edit waits for faculty president approval |
| Old-due request | Treasurer or financial secretary decides |
| Profile change request | Super admin decides |
| Maintenance-fee request | Faculty president decides |
| Deferred admission | Super admin or faculty president decides |
| Teller payment | Treasurer or financial secretary decides |

If a super admin creates a faculty-wide or departmental due, it follows the same scope rule: departmental items start with the departmental president, then the faculty president; faculty-wide items go straight to the faculty president. There is no separate officer stage between the proposer and the first president.

### Decision rules

- Nobody approves their own request. A proposer cannot vote at a later stage on the same item.
- A rejection requires a reason. The reason is stored with the request or teller record and in the audit log; approval decisions are also stored in the approvals table where the item uses that table. The requester sees the reason.
- The approved version of a due or account stays live while an edit is waiting for approval.
- A rejection returns the item to its creator with the reason. A changed request starts again at the applicable president stage.
- Repeating the same decision by the same admin is idempotent. A different admin cannot re-review an item that is already decided, and an out-of-scope or wrong-role decision is refused.
- A due edit that would leave the due active rechecks the payout account at final approval. If the account was retired while the edit was pending, the approval returns `409` and the due is not changed.
- Final approval of a due rechecks that its payout account is still active. A due cannot be published on a retired account.
- An account cannot be retired while any active or pending due uses it, or while it has unpaid obligations. Move the dues to another account first.

### Status names

| Item | Statuses |
| --- | --- |
| Due | `PENDING_DEPT`, `PENDING_FACULTY`, `ACTIVE`, `REJECTED`, `INACTIVE` (legacy `PENDING_OFFICER` rows are migrated) |
| Payout account | `PENDING_DEPT`, `PENDING_FACULTY`, `ACTIVE`, `REJECTED`, `RETIRED` (legacy `PENDING_OFFICER` rows are migrated) |
| Due edit | `PENDING_DEPT`, `PENDING_FACULTY`, `APPROVED`, `REJECTED` (legacy `PENDING_OFFICER` rows are migrated) |
| Account retirement | `PENDING_DEPT`, `PENDING_FACULTY`; the account itself becomes `RETIRED` or stays active after rejection |
| Teller | `PENDING`, `APPROVED`, `REJECTED` |
| Request | `PENDING`, `APPROVED`, `REJECTED` |
| Payment | `PENDING`, `SUCCESSFUL`, `FAILED`, `DUPLICATE`, `REFUNDED` |

## 6. Dues and payout accounts

### Dues

A due has a name, amount, session, department scope, level scope, optional deadline, one payout account and an active or inactive status.

- A due targets everyone or selected departments. A due ticked for two or more departments is a merged due.
- A due may target selected levels. A student sees only active current-session dues that match the student's department and level.
- A student cannot pay a hidden due by guessing its ID; eligibility is checked again at checkout.
- A deadline is a target date shown to students and admins, not a payment lock. After the deadline, a student can still pay while the due is active and the student is eligible. There is no automatic penalty, late fee or account block. A due with no deadline has no target date. A carried-forward due starts with a blank deadline.
- Changing an account number means creating a new payout account and moving the due to it, so old payments keep their history.

### Payout accounts

1. A treasurer or financial secretary enters the bank and account number.
2. The server asks Paystack for the account name. The same officer confirms that the returned name is correct.
3. The account goes through the approval chain for its scope.
4. At final approval, the server creates a Paystack subaccount and saves its code.
5. The account can now be attached to dues.

An account cannot be deleted. It can be retired. Retirement is blocked while any active or pending due uses the account, or while an unpaid obligation remains on a due that uses it. Payments already started still match their reference after retirement. Do not switch off the old Paystack subaccount until those payments have finished.

### Due edits

A due edit shows the old value and new value for every changed field. The approved version stays live until the applicable president approves the edit. Pending changes show the due name, session, status and number; who requested the change; every old and new value; and the stage still waiting. Advisors can read the detail without approve or reject controls.

Maintenance overrides are proposed by the super admin and approved by the faculty president. A due edit that would leave the due active revalidates the account at final approval.

### Carry forward

When a future session is created, every active due from the current session is copied into it automatically. A due that involves departments starts as `PENDING_DEPT`; a faculty-wide due starts as `PENDING_FACULTY`. The Dues and Sessions screen also has a Carry forward card for existing sessions or gaps.

- Each copy keeps the name, amount, maintenance override, payout account, departments and levels. The deadline is cleared.
- A source due can be copied into a session only once.
- A carried due starts as `PENDING_DEPT` when it involves departments, or `PENDING_FACULTY` when it is faculty-wide. Students do not see it and no obligation is created until the applicable president approves it.
- Faculty officers copy faculty dues only. Departmental officers copy dues in their departments only. The super admin keeps the full view.

## 7. Sessions, levels, graduation and deferment

### Sessions

One session is current. It controls which dues students see and which session receives new payments. Making a session current moves eligible students up one level: 100 to 200, 200 to 300 and 300 to 400.

- Making the same session current twice must not move students up twice. The app asks for confirmation because the action changes every student at once.
- Extension students stay extension students in later sessions.
- Each due a student owes is saved against that student with its session and level. It stays after the student changes level or department.
- Unpaid old dues remain. The student must clear older dues before paying a newer session's dues, oldest first. The student's level still advances.
- New students owe no dues from before they registered. They can request to pay an old due. A treasurer or financial secretary approves the request. A requested old due does not block current dues.
- Graduated students remain in the system for records and historical payments. They do not receive upcoming session dues unless they request them.

### Levels and graduation

| Level | Meaning |
| --- | --- |
| 100, 200, 300 | Moves up one level when a new session is made current |
| 400++ | A graduate who finished 400 in an earlier session. Shown as 400 with the last session in the past. No current-session dues. Can pay earlier-session or legacy receipts, or choose Continue as EXT |
| EXT | An extension student with current-session dues. Created when a 400++ graduate requests or pays a current-session due. Paystack and approved teller payments are both accepted |
| Inactive or deferred | Not promoted when a session is made current. The level and level-session link are held until reactivation |

A current-session due makes a 400++ graduate an EXT student. After every current-session due is cleared, the system returns the student to 400++ automatically. It sets level 400 and points `level_session_id` at the latest previous session. The return happens after a successful Paystack payment and after a teller approval. If more than one current-session due is unpaid, the student stays EXT until the last one is cleared. The money already paid stays in the current-session totals and the receipt stays valid. The student returns to EXT only if they choose Continue as EXT again, or a new current-session due is added and they request it.

### Deferred admission

1. The student opens Edit Profile and selects Request deferred admission.
2. The request needs a short reason and a readable image of the signed letter, 25–30 KB as JPG, PNG or WebP. The student must also submit the signed copy to NACOS.
3. The server stores the letter with the request. A request without a letter cannot be approved.
4. Only the super admin or faculty president can approve or reject. The dashboard shows a waiting-request alert, and Settings has a Deferred admission requests section with the letter link.
5. Approval deactivates the student, ends their login sessions, and keeps the current level and level-session link unchanged. Current obligations are not deleted.
6. Reactivation uses the normal Active switch. The student returns at the same level in the current session, and current-session dues are added again.

Freeze starts at approval. Deferment stops future promotion. It cannot undo a promotion that happened before approval. If a student defers after a new session has already moved them up, the earlier promotion stays.

## 8. Payments, receipts and deadlines

### Online payment with Paystack

1. The student picks a due.
2. The server checks eligibility and calculates the due amount, the maintenance fee and the Paystack fee.
3. It saves a pending payment with a copy of those amounts, the account and the accounting date and session.
4. It starts a Paystack transaction with the subaccount code. The part kept by the main account is the total minus the due, and the main account pays the Paystack fee.
5. Paystack sends a signed webhook. The server checks the signature, verifies the reference, amount and currency, then marks the payment successful.
6. One receipt is issued. A repeated webhook does nothing.

A pending Paystack payment or a pending teller blocks a second attempt on the same due. A successful payment also closes any pending teller for that due.

### Bank teller payments

This flow is used for current-session dues, earlier-session dues and legacy receipts.

1. The student chooses a current-session due, an earlier-session due, or Older session receipt (not listed).
2. The student enters the bank, teller number, date paid, amount and a photo of the teller. For a legacy receipt, they also enter the older session in `YYYY/YYYY` form and the due name. The due-name field suggests existing current and earlier due names, still accepts a custom name, and applies sentence case on blur and on the server.
3. The form shrinks the photo to 25–30 KB (grayscale, resized) before upload and the student checks that it is still readable.
4. A review panel shows the student, matric, session, due name, bank, teller number, date and amount. The send button stays disabled until the student confirms that the details match the teller. Edit details returns to the form without losing the photo or notes.
5. A treasurer or financial secretary checks the teller against the bank record.
6. If approved, the payment is saved as successful, a receipt is issued, and the amount flows into the totals described below. If rejected, the obligation stays unpaid, the student sees the reason and can correct and resubmit.

No maintenance or Paystack fee is added to a teller payment. The same teller number must never be accepted twice. A pending teller blocks another payment attempt on the same due.

### Accounting session

The accounting session is the academic session active on the payment date. The receipt and due keep the session the student asked for. These are separate fields on the payment.

| Case | Cash session | Expected / outstanding | Receipt shows |
| --- | --- | --- | --- |
| Current-session due paid now | Current | Current due clears | Current |
| Earlier-session due paid now | Current | Earlier due clears | Earlier |
| Earlier-session due paid long ago | Session of payment date | Earlier due clears | Earlier |
| Legacy receipt paid now | Current | No expected due | Earlier |
| Legacy receipt paid long ago | Session of payment date, if mapped | No expected due | Earlier |

Teller payments use the date the student entered as paid on. Paystack uses the paid-at date returned by Paystack. Earlier-session dues can be cleared online or by teller. Legacy internal receipts remain bank-only. If the session already exists in Academic Sessions, the earlier-session due path is required.

Expected dues and outstanding balances are reported by due session. Cash collected is reported by payment date. Migration `0012_payment_accounting` backfills the accounting date and accounting session for existing payments and keeps both fields on every new payment.

### Totals

| Payment | Current collected | Current expected / outstanding | Notes |
| --- | --- | --- | --- |
| Current-session due paid by a current student | Yes | Yes, the obligation clears | Paystack or approved teller; same totals |
| Current-session due paid by an EXT student | Yes | Yes, the obligation clears | After the last current due clears, the student returns to 400++ |
| Earlier-session due | No | No | Appears in that earlier session's reports and in Transactions with its session label |
| Legacy receipt | Yes | No | Real cash received now; it must not inflate current expected or outstanding dues |

### Receipts and verification

Anyone can verify a receipt without logging in, from the landing page or the verification page.

1. The person enters the receipt code, such as `NCS-2425-000184`.
2. The server returns `valid`, `cancelled` or `not found`.
3. A valid result shows only the student's name, matric number if any, department, due, session, amount and date paid. It shows no email or phone number.

Every Paystack or approved teller payment gets a unique code. Repeated attempts are rate-limited, and real codes include a random part so they cannot be guessed one after another.

### Pending payments, refunds and errors

- Check pending asks Paystack again and marks confirmed payments paid.
- A transfer of the wrong amount is refunded by Paystack, so the due stays unpaid.
- A second successful payment for the same due is blocked. If a duplicate is detected, it is flagged and can be refunded.
- A refund records that the money was returned and cancels the receipt. The due becomes outstanding again.
- A pending payment keeps the amount it started with even if the due is edited during checkout.
- A webhook missed by the server is picked up by the scheduled recheck and by the daily reconciliation.

## 9. Maintenance fee and pricing

The student sees three lines:

| Line | Example | Goes to |
| --- | --- | --- |
| Departmental due | ₦3,000.00 | That due's Paystack subaccount |
| Maintenance fee | ₦100.00 | The main Paystack account |
| Paystack fee | ₦148.74 | Paystack |
| Total charged | ₦3,248.74 | |

The example uses Paystack's standard local rate: 1.5% plus ₦100, with the ₦100 waived under ₦2,500 and the fee capped at ₦2,000. The fee is calculated on the total, so it is slightly more than the rate applied to ₦3,100.

Paystack also lists a different rate for educational institutions. NACOS should confirm which rate applies. The rate is a setting; a rate that differs by payment method would need extra logic.

The maintenance fee is a flat amount. There is one default, with an optional override on each due. It is charged on every Paystack payment, including old dues paid late. Changing it affects new payments only. Teller payments carry no maintenance fee. Staff can read the current fee in Settings; public and student responses do not expose it.

## 10. Student records

Student records are edited in one place, and every rejection carries a note the requester can read.

### Full student profile

- Super admins and the faculty president can edit name, matric, email, phone, department, level and active status from the Students list.
- The same dialog edits current and graduated records. A current 400 record can be moved to 400++ directly.
- The student self-service page edits name, phone and password. Email changes need the current password. Matric, department and level stay request-only.
- Matric and email must be unique. Every profile change is audited as `STUDENT_PROFILE_EDITED` with the previous values.

### Safety rules

- Setting 400++ deletes unpaid current-session dues only. A payment or teller on a current-session due blocks the save with HTTP `409`.
- Earlier-session dues, legacy receipts and payment history are never removed by a profile edit.
- Active off ends all student sessions and keeps the current level. Active on returns the student at the same level in the current session and adds current-session dues.
- A 400++ record shows level 400 with the last session in the past. Returning to 400 adds the current-session dues.

## 11. Notifications and decision notes

The notification feed is the working queue for staff and the status feed for students.

- Admins see pending requests, pending tellers, due and account approvals, due edits, retirements, session edits and recent decisions in their scope.
- Students see pending requests, pending tellers, pending payments and recent decisions on their own record.
- Pending items are action items. They stay visible until the underlying item is decided. Marking updates as read does not dismiss them.
- "Mark updates as read" clears decision updates only. The backend ignores a read record while an item is still pending, so a pending approval or student request survives a reload.
- Decision updates are kept for a recent window and can be marked read.
- Every rejection needs a note. The requester sees the note on the request card, teller card, deferred admission card or notification feed. The admin request table has a Note column.
- The reason is stored with the request or teller record and in the audit log. Approval records also store the decision where the item uses the approvals table.
- Migration `0019_notifications.sql` adds the notification read records used by this feed.

## 12. Reports, reconciliation and audit

### Reports

Admins can download the report they are viewing as Excel-ready CSV or PDF.

- Reports include the student list with payment status, department breakdown, transactions and reconciliation.
- The export follows the filters on screen, such as session, department, level, due and date.
- Each admin can export only what their role lets them view. Departmental advisors get totals, not individual transactions.
- Every export is recorded in the audit log because it contains student details.

### Reconciliation

The daily reconciliation compares Paystack's successful payments with the local records and lists any that do not match. Check pending asks Paystack again. A scheduled job rechecks pending payments after a missed webhook. A successful payment and an approved teller for the same due cannot both clear it.

### Audit and security events

Every administrator change, approval, rejection and security event is written to the audit log with who, when, the old value and the new value. Audit entries cannot be edited or deleted. Audit Logs are readable by the super admin, faculty president and faculty advisor. Security Events remain super-admin only.

## 13. Security, privacy and error handling

- The server is the authority for eligibility, price, account and role checks. The frontend only presents the result.
- Sessions are held in secure cookies. Writes require JSON, reject non-JSON bodies and reject cross-origin writes. Authentication and payment endpoints are rate-limited. Login, registration, password change, password reset and 2FA were exercised with 38 checks: tampered cookies, role escalation, duplicate identity, SQL-shaped login input, brute force, cross-origin writes and session invalidation all behaved correctly.
- Receipt verification is public but exposes only the minimum fields needed to confirm a payment.
- User-facing network copy is: "Network error. Check your connection and try again." Raw HTTP status, URL, response body and cause go to the console only. `5xx` responses do not expose server text to the page. The one exception is a deliberate `503` setup message, such as password reset not being configured, because the user needs that instruction.
- Payment integrity is enforced in the database. Migrations `0016_close_pending_after_success` and `0017_payment_update_lock` close a pending teller after success and guard payment updates so only one attempt can win a due.
- If the database is damaged, restore from D1 Time Travel and compare with Paystack records.

### Operational failures

| Problem | How it is handled |
| --- | --- |
| Money sent but not showing | Student or officer taps Check pending; the server asks Paystack again |
| Webhook missed | A scheduled job rechecks pending payments |
| Paid twice for one due | Flag the second payment and refund it |
| Wrong bank account added | Name check and president approval before use; if money was already paid out, recover it from the holder |
| Payout bank account closed | Retire it, add a new account and contact Paystack about unsettled money |
| Due amount edited during checkout | The payment keeps the amount it started with |
| Paystack or bank downtime | Payment stays pending; nothing is marked paid without confirmation |
| Our server down | Recheck pending payments when it returns |
| Database damaged | Restore from D1 Time Travel, then compare with Paystack records |

Paystack's account numbers for pay by transfer are temporary. A transfer made after the number expires is refunded automatically. The checkout tells students not to save or reuse the number.

## 14. Platform, environments and running costs

### System stack

| Part | Tool |
| --- | --- |
| Frontend | React and TypeScript, served as Cloudflare Workers static files |
| Backend | Cloudflare Workers with Hono |
| Database | Cloudflare D1 (SQLite) |
| Teller photos | Cloudflare R2 |
| Login | Built into the backend |
| Email | Resend |
| Payments | Paystack |
| Code and deployment | GitHub |

One Worker per environment serves the React app and the API.

### Environments

| | Development | Production |
| --- | --- | --- |
| Address | Development subdomain | Main domain |
| Workers, D1 and R2 | Separate copies | Separate copies |
| Paystack keys | Test | Live |
| Data | Made-up students | Real students |

Changes are tested in development before they go to production. The Paystack webhook is set to `https://YOUR-ADDRESS/api/v1/webhooks/paystack`; use test keys in development and live keys in production.

### Running costs

| Item | Cost |
| --- | --- |
| Workers Paid plan | $5 a month |
| Domain (.com.ng) | About $11 a year, varies by registrar |
| D1, R2 and Resend | Free allowances at the expected size |
| Paystack | Per transaction, paid by the student |

That is about $71 for the first year. One Workers Paid subscription covers both environments.

## 15. Current implementation and verification

### Implemented capabilities

The running system includes:

- Student and admin login, password reset, first-login password change and optional admin two-factor authentication.
- Student dashboard, active dues, payment history, receipt view and receipt verification.
- Paystack checkout, webhook, check pending, receipts and duplicate/refund handling.
- Bank teller submission, photo preparation, review-before-send, approval and rejection.
- Old-due requests, profile change requests, maintenance-fee requests and deferred admission with a signed letter.
- Dues creation and editing, maintenance overrides, carry forward and due approval chains.
- Payout account creation, Paystack subaccount creation, account retirement and scope checks.
- Sessions, current-session promotion, 400++ and EXT handling, and deferred admission.
- Reports, CSV/PDF export, reconciliation, audit logs and security events.
- Admin management, role and department scope, administrator profile editing, two-factor reset and super-admin protection.
- Notification feed with pending-action persistence.
- Approval and rejection across dues, due edits, accounts, retirements, requests, tellers and session edits.

Google sign-in and bulk student import are not part of the system.

### Release gate

The release gate is:

- Backend TypeScript typecheck passes.
- Backend tests pass.
- Frontend production build passes.

### Verification evidence

- Backend typecheck passes.
- Backend tests pass, including SQL, teller, approval, multi-department scope, double-pay/arrears, graduate extension, 400++ correction, profile level change, carry forward, automatic carry forward, extension reversion and deferred-level groups.
- Frontend production build passes.
- Approval unit tests cover departmental-to-faculty routing, merged and faculty-wide scope, self-approval refusal, wrong-department refusal, rejection and legacy-stage removal.
- An authentication audit covered 38 checks across registration validation, duplicate identity, role injection, login, tampered sessions, role gates, SQL-shaped login input, CSRF/origin checks, email and password changes, logout and brute-force throttling.
- Admin authentication checks covered temporary-password enforcement, 2FA setup and confirmation, missing-code refusal, one-time code replay refusal, and single-session enforcement for staff.
- A due edit was tested against an account retired while the edit was pending. The edit now returns `409` and leaves the due on its previous account.
- A Playwright pass checked that departmental officers see only the dues and payout accounts they can act on, and that account choices are filtered to their scope.
- Admin profile permission checks passed: a faculty president receives `403` when editing a super admin, can edit a non-super-admin, and a super admin can edit another super admin. Duplicate emails return `422`.
- A 390px-wide Playwright pass covered all admin pages. No page overflowed horizontally, the first three Settings cards stack correctly, the contact rows stack with full-width Edit buttons, and the administrator profile dialog fits the viewport.
- A contact-detail save test changed the association name, confirmed the new value in the public landing footer, then restored the original value. The public footer preview matched the saved values at both steps.

### Manual acceptance checks

| Check | Expected result |
| --- | --- |
| Faculty due: proposer tries to approve | Refused |
| Faculty due: treasurer or financial secretary tries to approve | Refused; only a president decides |
| Faculty due: faculty president approves | Due becomes `ACTIVE` and obligations are created for eligible students |
| Departmental due: officer outside the department approves | Refused |
| Departmental due: departmental president approves | Due moves to the faculty president |
| Departmental due: faculty president approves | Due becomes `ACTIVE` |
| Merged due: departmental president approves | Due moves to the faculty president |
| Merged due: faculty president approves | Due becomes `ACTIVE` |
| Reject at any stage without a reason | Refused |
| Reject with a reason | Item becomes `REJECTED`; no obligations or money records are created; requester sees the reason |
| Approve a due edit | Due changes only after the departmental (if any) and faculty approvals |
| Retire an account used by a due | Refused with a conflict |
| Approve a due edit after its destination account is retired | Refused with `409`; due unchanged |
| Approve a teller | One successful payment and one receipt; pending teller closes |
| Reject a teller | No payment; student sees the reason and can resubmit |
| Mark updates as read | Pending approvals and pending student requests remain visible |
| Non-current session edit | Refused |

## 16. Risks and open questions

### Risks to watch

- Double payment: block a second successful payment of the same due by the same student and handle two checkouts open at once.
- Refunds: Paystack fees may not come back. Decide who bears that loss.
- Handover each session: deactivate old officers and invite new ones. An absent president can stall approvals, so decide who can stand in.
- One super admin: keep a second one for recovery.
- Open registration: there is no email ownership check, so someone could register an unregistered student's email or matric number. Unique indexes and super-admin correction limit the damage, but add email verification before production if impersonation matters.
- Teller reuse: the same teller number must never be accepted twice.
- External dependency: Paystack downtime leaves payments pending; nothing is marked paid without confirmation.
- Account retirement: do not switch off an old Paystack subaccount until payments already started have finished.

### Open questions

- Who owns the main Paystack account and receives the maintenance fee?
- Should a requested old due block current dues once approved? The current design says no.
- Is it right that teller payments carry no maintenance fee? The current implementation charges it only on Paystack.
- Should a hard payment cut-off after a deadline exist? It is not implemented. A hard cut-off needs its own rule, UI text and checkout check.
- Should a deferred student keep current-session obligations while inactive? The current design keeps them, because deferment freezes the record rather than deleting debts.
- Should an admin be able to create a legacy receipt on behalf of a student? Not yet.

## 17. Glossary

| Term | Meaning |
| --- | --- |
| Due | A charge for a session, with an amount, scope and payout account |
| Obligation | A student's unpaid or paid record for a particular due |
| Payout account | The bank account that receives a due's money; represented in Paystack by a subaccount |
| Subaccount | A Paystack account that receives the due portion of a payment |
| Merged due | A due that targets two or more departments and needs a departmental president from any included department |
| Current session | The academic session that controls current dues and payments |
| Accounting session | The session active on the payment date; separate from the due session |
| 400++ | A graduate record with no current-session dues |
| EXT | An extension student with current-session dues |
| Legacy receipt | A bank-only record for a session that has no Academic Sessions entry |
| Teller | A bank payment supported by a teller number and photo |
| Pending item | A request, teller or approval waiting for a decision; it cannot be dismissed by marking updates as read |
