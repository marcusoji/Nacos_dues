import { AccessTokenPayload } from "../utils/tokens";

// Augments Express's Request type so `req.user` and `req.rawBody` are
// typed everywhere without casting. `rawBody` is populated only on the
// Paystack webhook route (see app.ts) and is what the HMAC signature check
// is computed against — see middleware/security.ts note on why we don't
// hash JSON.stringify(req.body) instead.
declare global {
  namespace Express {
    interface Request {
      user?: AccessTokenPayload;
      rawBody?: Buffer;
      requestId?: string;
    }
  }
}

export {};
