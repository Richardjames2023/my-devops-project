import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import type { Request } from "express";

const rateLimitMessage = (message: string) => ({ message });

function wishlistRateLimitKey(req: Request): string {
  const customerId = (req as Request & { user?: { id: string } }).user?.id;
  return customerId ?? ipKeyGenerator(req.ip ?? "");
}

// Authentication
export const registrationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many registration attempts. Please try again later."),
});

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many login attempts. Please try again later."),
});

export const accountDeletionCancellationIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many cancellation attempts. Please try again later."),
});

export const accountDeletionCancellationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: (req: Request) => {
    const email = typeof req.body?.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
    return `${ipKeyGenerator(req.ip ?? "")}:${email}`;
  },
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many cancellation attempts. Please try again later."),
});

export const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many token refresh attempts. Please try again later."),
});

export const forgotPasswordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many password reset requests. Please try again later."),
});

export const resetPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many password reset attempts. Please try again later."),
});

// Guest session creation
export const guestSessionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many requests. Please try again later."),
});

// Guest order creation
export const guestOrderLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many checkout attempts. Please try again later."),
});

// Guest order retrieval
export const guestOrderRetrievalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many order retrieval requests. Please try again later."),
});

// Guest payment initialization
export const guestPaymentLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many payment attempts. Please try again later."),
});

// Guest payment verification
export const guestPaymentVerificationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many payment verification attempts. Please try again later."),
});


// Customer wishlist access
export const wishlistReadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  keyGenerator: wishlistRateLimitKey,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many wishlist requests. Please try again later."),
});

export const wishlistMutationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  keyGenerator: wishlistRateLimitKey,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many wishlist changes. Please try again later."),
});


type ChatRateLimitRequest = Request & {
  chatOwner?: { type: "CUSTOMER" | "GUEST"; id: string };
};

function chatRateLimitKey(req: Request): string {
  const owner = (req as ChatRateLimitRequest).chatOwner;
  return owner
    ? `chat:${owner.type}:${owner.id}`
    : ipKeyGenerator(req.ip ?? "");
}

// Chat endpoints are mounted after chat identity resolution.
export const chatConversationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: chatRateLimitKey,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many chat conversations created. Please try again later."),
});

export const chatReadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  // Socket.IO delivers messages immediately; this limit accommodates the
  // slower REST recovery poll plus initial history and reconnect reads.
  limit: 180,
  keyGenerator: chatRateLimitKey,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many chat history requests. Please try again later."),
});

export const chatMessageLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  keyGenerator: chatRateLimitKey,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many chat messages. Please try again later."),
});

export const chatHandoffLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: chatRateLimitKey,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many human support requests. Please try again later."),
});


// Authenticated delivery-agent GPS ingestion; allow frequent live position updates.
export const deliveryAgentLocationLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  keyGenerator: (req: Request) => {
    const deliveryAgentId = (req as Request & { user?: { id: string } }).user?.id;
    return deliveryAgentId ? `delivery-agent:${deliveryAgentId}` : ipKeyGenerator(req.ip ?? "");
  },
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitMessage("Too many GPS updates. Please try again shortly."),
});
