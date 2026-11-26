import { TRPCError } from "@trpc/server";
import { publicProcedure, router } from "./_core/trpc";
import { getLandingPreviewPosts } from "./landingPreview";
import { createRateLimiter } from "./rateLimit";

const previewLimiter = createRateLimiter({ maxAttempts: 60, windowMs: 60_000, action: "public preview requests" });

export const landingRouter = router({
  preview: publicProcedure.query(async ({ ctx }) => {
    // Avoid HTTP/shared caching of a snapshot whose audience may change.
    ctx.res.setHeader("Cache-Control", "no-store");
    const forwarded = ctx.req.headers["x-forwarded-for"];
    const ip = (typeof forwarded === "string" ? forwarded.split(",")[0].trim() : null) || ctx.req.socket?.remoteAddress || "unknown";
    previewLimiter.check(ip);
    try {
      return { posts: await getLandingPreviewPosts() };
    } catch {
      // Preview failures must not affect registration/login or expose SQL errors.
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Public previews are temporarily unavailable. You can still sign in." });
    }
  }),
});
