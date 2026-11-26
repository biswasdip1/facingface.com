import { useState, useRef } from "react";
import { startAuthentication, browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { trpc } from "@/lib/trpc";
import BrandMark from "@/components/BrandMark";
import { SIGNUP_AGE_DECLARATION, SIGNUP_GUARDIAN_DECLARATION } from "@shared/registration";
import LandingPostPreview from "@/components/LandingPostPreview";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import styles from "./Landing.module.css";

// Visitor-only landing. The public preview does not reuse the signed-in feed.
// Authentication handlers below are unchanged.
// Auth is fully self-contained: email + password only.

type View = "login" | "signup";

export default function Landing() {
  const [view, setView] = useState<View>("login");
  const [signInPrompt, setSignInPrompt] = useState(false);
  const [authFocused, setAuthFocused] = useState(false);
  const authRef = useRef<HTMLDivElement>(null);
  const focusAuth = (next: View) => {
    setView(next);
    setSignInPrompt(false);
    window.setTimeout(() => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      authRef.current?.scrollIntoView({ behavior: reduce ? "instant" : "smooth", block: "start" });
      authRef.current?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
    }, 100);
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <a href="/" className={styles.wordmark}><BrandMark size={42} decorative /><span>FacingFace</span></a>
        <span className={styles.mission}>For Nepalese communities. Open to everyone.</span>
      </header>
      <main className={styles.main}>
        <div className={styles.authColumn}>
          <div className={styles.intro}>
            <span className={styles.eyebrow}>Your community. Your conversation.</span>
            <h1>Connect with people.<br /><span>Share your voice.</span></h1>
            <p>Connect with friends and the world around you.</p>
            <p className={styles.nepali}>साथीहरू र तपाईंको वरपरको संसारसँग जोडिनुहोस्।</p>
          </div>
          <div ref={authRef} id="landing-auth" className={styles.authForm} onFocusCapture={() => setAuthFocused(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setAuthFocused(false); }}>
            {view === "login"
              ? <LoginForm onSwitchToSignup={() => setView("signup")} />
              : <SignupForm onSwitchToLogin={() => setView("login")} />}
          </div>
          <p className={styles.ageNote}>A community for people aged 13 and older.</p>
        </div>
        <div className={styles.previewColumn}>
          <LandingPostPreview onRequestSignIn={() => setSignInPrompt(true)} suspend={signInPrompt || view === "signup" || authFocused} />
        </div>
      </main>
      <footer className={styles.footer}>
        <div className={styles.footerLinks}>
          {[
            { label: "About", href: "/about" },
            { label: "Help", href: "/help" },
            { label: "Privacy", href: "/privacy" },
            { label: "Terms", href: "/terms" },
            { label: "Child Safety", href: "/child-safety" },
            { label: "Advertising", href: "/advertising" },
            { label: "Cookies", href: "/cookies" },
          ].map(({ label, href }) => (
            <a key={label} href={href}>{label}</a>
          ))}
        </div>
        <p>FacingFace.com · <a href="mailto:direct.letter@gmail.com">direct.letter@gmail.com</a></p>
        <p>© 2026 FacingFace.com. All rights reserved.</p>
      </footer>
      <Dialog open={signInPrompt} onOpenChange={setSignInPrompt}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Join the conversation</DialogTitle><DialogDescription>You are viewing a public preview. Sign in to open posts and profiles, react or comment.</DialogDescription></DialogHeader>
          <div className={styles.promptActions}>
            <button type="button" onClick={() => focusAuth("login")}>Sign in</button>
            <button type="button" onClick={() => focusAuth("signup")}>Create an account</button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Log In Form ─────────────────────────────────────────────────────────────
function LoginForm({ onSwitchToSignup }: { onSwitchToSignup: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isUnverifiedError, setIsUnverifiedError] = useState(false);
  const [resendSent, setResendSent] = useState(false);
  const resendMutation = trpc.auth.resendVerification.useMutation({
    onSuccess: () => setResendSent(true),
  });
  const [needs2FA, setNeeds2FA] = useState(false);
  const [pendingToken, setPendingToken] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const utils = trpc.useUtils();

  const loginMutation = trpc.auth.emailLogin.useMutation({
    onSuccess: async (data) => {
      if (data.needs2FA && data.pendingToken) {
        setPendingToken(data.pendingToken);
        setNeeds2FA(true);
        setError("");
      } else {
        try {
          if (data.user) {
            utils.auth.me.setData(undefined, data.user);
          }

          const user = await utils.auth.me.fetch().catch((err: any) => {
            console.warn("[Login] Session readback failed after successful password login; using login response user if available:", err);
            return data.user ?? null;
          });

          if (user || data.user) {
            window.location.href = "/";
            return;
          }
          setError("Login was accepted, but your session could not be opened. Please refresh the page and try again.");
        } catch (err: any) {
          console.error("[Login] Session setup failed after successful password login:", err);
          setError(err?.message ? `Login was accepted, but session loading failed: ${err.message}` : "Login was accepted, but session loading failed. Please try again.");
        }
      }
    },
    onError: (e) => {
      setError(e.message);
      const msg = e.message.toLowerCase();
      setIsUnverifiedError(
        msg.includes("verify") || msg.includes("not verified") || msg.includes("verification")
      );
    },
  });

  const totpLoginMutation = trpc.auth.totpLogin.useMutation({
    onSuccess: () => { window.location.reload(); },
    onError: (e) => { setError(e.message); setTotpCode(""); },
  });

  const passkeyAuthOptionsMutation = trpc.auth.passkeyAuthOptions.useMutation();
  const verifyPasskeyMutation = trpc.auth.verifyPasskeyAuth.useMutation({
    onSuccess: () => { window.location.reload(); },
    onError: (e) => setError(e.message),
  });

  const handlePasskeyLogin = async () => {
    if (!browserSupportsWebAuthn()) {
      setError("Your browser does not support passkeys.");
      return;
    }
    setError("");
    try {
      const { options, challengeId } = await passkeyAuthOptionsMutation.mutateAsync();
      const response = await startAuthentication({ optionsJSON: options });
      await verifyPasskeyMutation.mutateAsync({ challengeId, response });
    } catch (err: any) {
      if (err?.name === "NotAllowedError") {
        setError("Passkey sign-in was cancelled.");
      } else {
        setError(err?.message ?? "Passkey sign-in failed.");
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!email || !password) { setError("Please enter your email and password."); return; }
    loginMutation.mutate({ email, password });
  };

  // 2FA step
  if (needs2FA) {
    return (
      <div className="rounded-2xl shadow-2xl overflow-hidden" style={{ background: "#fff" }}>
        <div className="px-8 pt-8 pb-2 text-center">
          <BrandMark size={48} className="mx-auto mb-4" />
          <h2 className="text-xl font-bold mb-1" style={{ color: "#1c1e21" }}>Two-Factor Authentication</h2>
          <p className="text-sm" style={{ color: "#65676b" }}>Enter the 6-digit code from your authenticator app, or a backup code.</p>
        </div>
        <form
          onSubmit={(e) => { e.preventDefault(); if (totpCode.trim()) totpLoginMutation.mutate({ pendingToken, code: totpCode.trim() }); }}
          className="px-8 pb-6 flex flex-col gap-3 mt-4"
        >
          {error && (
            <div className="text-sm px-3 py-2 rounded-lg" style={{ background: "#fff0f0", color: "#c0392b", border: "1px solid #fcc" }}>{error}</div>
          )}
          <input
            type="text"
            inputMode="text"
            aria-label="Authenticator or backup code"
            placeholder="Authenticator or backup code"
            value={totpCode}
            onChange={(e) => setTotpCode(e.target.value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 8))}
            maxLength={8}
            autoCapitalize="characters"
            spellCheck={false}
            autoFocus
            autoComplete="one-time-code"
            className="w-full px-4 py-3 rounded-lg border text-center text-2xl font-mono tracking-widest outline-none"
            style={{ borderColor: "#dadde1", color: "#1c1e21", letterSpacing: "0.3em" }}
            onFocus={(e) => (e.currentTarget.style.borderColor = "#1877f2")}
            onBlur={(e) => (e.currentTarget.style.borderColor = "#dadde1")}
          />
          <button
            type="submit"
            disabled={totpLoginMutation.isPending || totpCode.length < 6}
            className="w-full py-3 rounded-lg font-bold text-white text-lg transition-opacity hover:opacity-90 disabled:opacity-60"
            style={{ background: "#1877f2" }}
          >
            {totpLoginMutation.isPending ? "Verifying…" : "Verify"}
          </button>
          <button type="button" onClick={() => { setNeeds2FA(false); setPendingToken(""); setTotpCode(""); setError(""); }} className="text-sm text-center" style={{ color: "#65676b" }}>
            ← Back to login
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="rounded-2xl shadow-2xl overflow-hidden" style={{ background: "#fff" }}>
      <div className="px-8 pt-8 pb-2 text-center">
        <BrandMark size={48} className="mx-auto mb-4" />
         <h2 className="text-xl font-bold mb-1" style={{ color: "#1c1e21" }}>Log in to FacingFace</h2>
        <p className="text-sm" style={{ color: "#65676b" }}>Enter your email and password below.</p>
      </div>
      <form onSubmit={handleSubmit} className="px-8 pb-6 flex flex-col gap-3 mt-4">
        {error && (
          <div className="text-sm px-3 py-2 rounded-lg" style={{ background: "#fff0f0", color: "#c0392b", border: "1px solid #fcc" }}>
            {error}
            {isUnverifiedError && !resendSent && (
              <div className="mt-2">
                <button
                  type="button"
                  onClick={() => resendMutation.mutate({ email, origin: window.location.origin })}
                  disabled={resendMutation.isPending || !email}
                  className="text-xs font-bold underline disabled:opacity-60"
                  style={{ color: "#1877f2", background: "none", border: "none", cursor: "pointer", padding: 0 }}
                >
                  {resendMutation.isPending ? "Sending…" : "Resend verification email"}
                </button>
              </div>
            )}
            {isUnverifiedError && resendSent && (
              <div className="mt-2 text-xs" style={{ color: "#27ae60" }}>
                ✓ Verification email sent — check your inbox.
              </div>
            )}
          </div>
        )}

        <input
          type="email"
          placeholder="Email address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          className="w-full px-4 py-3 rounded-lg border text-sm outline-none"
          style={{ borderColor: "#dadde1", color: "#1c1e21", fontSize: "16px" }}
          onFocus={(e) => (e.currentTarget.style.borderColor = "#1877f2")}
          onBlur={(e) => (e.currentTarget.style.borderColor = "#dadde1")}
        />

        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          className="w-full px-4 py-3 rounded-lg border text-sm outline-none"
          style={{ borderColor: "#dadde1", color: "#1c1e21", fontSize: "16px" }}
          onFocus={(e) => (e.currentTarget.style.borderColor = "#1877f2")}
          onBlur={(e) => (e.currentTarget.style.borderColor = "#dadde1")}
        />

        <button
          type="submit"
          disabled={loginMutation.isPending}
          className="w-full py-3 rounded-lg font-bold text-white text-lg transition-opacity hover:opacity-90 disabled:opacity-60"
          style={{ background: "#1877f2" }}
        >
          {loginMutation.isPending ? "Logging in…" : "Log in"}
        </button>

        <div className="text-center">
          <a href="/forgot-password" style={{ color: "#1877f2", fontSize: "14px" }}>
            Forgot password?
          </a>
        </div>
        <div className="relative flex items-center gap-3 my-1">
          <div className="flex-1 border-t" style={{ borderColor: "#dadde1" }} />
          <span className="text-xs font-bold uppercase tracking-widest" style={{ color: "#8a8d91" }}>or</span>
          <div className="flex-1 border-t" style={{ borderColor: "#dadde1" }} />
        </div>
        <button
          type="button"
          onClick={handlePasskeyLogin}
          disabled={passkeyAuthOptionsMutation.isPending || verifyPasskeyMutation.isPending}
          className="w-full py-3 rounded-lg font-bold text-sm flex items-center justify-center gap-2 border-2 transition-colors hover:bg-gray-50 disabled:opacity-50"
          style={{ borderColor: "#dadde1", color: "#1c1e21", background: "transparent" }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"/>
            <path d="M10 10v2a2 2 0 0 0 4 0v-2"/>
            <path d="M8 10a4 4 0 1 1 8 0"/>
            <path d="M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/>
          </svg>
          {passkeyAuthOptionsMutation.isPending || verifyPasskeyMutation.isPending
            ? "Verifying…"
            : "Sign in with Passkey / Biometrics"}
        </button>

        <div className="flex items-center gap-3 my-1">
          <div className="flex-1 h-px" style={{ background: "#dadde1" }} />
        </div>

        <div className="text-center">
          <button
            type="button"
            onClick={onSwitchToSignup}
            className="px-6 py-3 rounded-lg font-bold text-white text-sm transition-opacity hover:opacity-90"
            style={{ background: "#42b72a" }}
          >
            Create new account
          </button>
        </div>
      </form>
    </div>
  );
}

// ─── Sign Up Form ─────────────────────────────────────────────────────────────
function SignupForm({ onSwitchToLogin }: { onSwitchToLogin: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [ageDeclarationAccepted, setAgeDeclarationAccepted] = useState(false);

  const registerMutation = trpc.auth.register.useMutation({
    onSuccess: () => {
      sessionStorage.setItem("ff_pending_email", email);
      window.location.href = "/check-your-email";
    },
    onError: (e) => setError(e.message),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!name || !email || !password || !confirm) { setError("Please fill in all fields."); return; }
    if (password !== confirm) { setError("Passwords do not match."); return; }
    if (password.length < 6) { setError("Password must be at least 6 characters."); return; }
    if (!ageDeclarationAccepted) { setError("Please confirm that you are 13 years old or older and meet the eligibility requirements."); return; }
    registerMutation.mutate({ name, email, password, origin: window.location.origin, ageDeclarationAccepted: true });
  };

  const inputStyle = {
    borderColor: "#dadde1",
    color: "#1c1e21",
    fontSize: "16px",
  };

  return (
    <div className="rounded-2xl shadow-2xl overflow-hidden" style={{ background: "#fff" }}>
      <div className="px-8 pt-8 pb-2 text-center">
        <BrandMark size={48} className="mx-auto mb-4" />
        <h2 className="text-xl font-bold mb-1" style={{ color: "#1c1e21" }}>Create a new account</h2>
        <p className="text-sm" style={{ color: "#65676b" }}>It's quick and easy.</p>
      </div>

      <form onSubmit={handleSubmit} className="px-8 pb-6 flex flex-col gap-3 mt-4">
        {error && (
          <div className="text-sm px-3 py-2 rounded-lg" style={{ background: "#fff0f0", color: "#c0392b", border: "1px solid #fcc" }}>
            {error}
          </div>
        )}

        <input
          type="text"
          placeholder="Full name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          className="w-full px-4 py-3 rounded-lg border text-sm outline-none"
          style={inputStyle}
          onFocus={(e) => (e.currentTarget.style.borderColor = "#1877f2")}
          onBlur={(e) => (e.currentTarget.style.borderColor = "#dadde1")}
        />

        <input
          type="email"
          placeholder="Email address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          className="w-full px-4 py-3 rounded-lg border text-sm outline-none"
          style={inputStyle}
          onFocus={(e) => (e.currentTarget.style.borderColor = "#1877f2")}
          onBlur={(e) => (e.currentTarget.style.borderColor = "#dadde1")}
        />

        <input
          type="password"
          placeholder="New password (min. 6 characters)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          className="w-full px-4 py-3 rounded-lg border text-sm outline-none"
          style={inputStyle}
          onFocus={(e) => (e.currentTarget.style.borderColor = "#1877f2")}
          onBlur={(e) => (e.currentTarget.style.borderColor = "#dadde1")}
        />

        <input
          type="password"
          placeholder="Confirm password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoComplete="new-password"
          className="w-full px-4 py-3 rounded-lg border text-sm outline-none"
          style={inputStyle}
          onFocus={(e) => (e.currentTarget.style.borderColor = "#1877f2")}
          onBlur={(e) => (e.currentTarget.style.borderColor = "#dadde1")}
        />

        <div className="rounded-lg border p-3" style={{ borderColor: "#dadde1", background: "#f7f8fa" }}>
          <label htmlFor="signup-age-declaration" className="flex items-start gap-3 cursor-pointer text-sm" style={{ color: "#1c1e21" }}>
            <input
              id="signup-age-declaration"
              name="ageDeclarationAccepted"
              type="checkbox"
              required
              checked={ageDeclarationAccepted}
              onChange={(e) => { setAgeDeclarationAccepted(e.target.checked); setError(""); }}
              aria-describedby="signup-guardian-declaration signup-age-help"
              className="mt-1 h-4 w-4 shrink-0 accent-[#1877f2]"
            />
            <span>
              <strong>{SIGNUP_AGE_DECLARATION}</strong>
              <span id="signup-guardian-declaration" className="block mt-1 text-xs">{SIGNUP_GUARDIAN_DECLARATION}</span>
            </span>
          </label>
          <p id="signup-age-help" className="mt-2 text-xs" style={{ color: "#65676b" }}>FacingFace is not available to children under 13. No birth year or identity document is requested for this declaration.</p>
        </div>

        <p className="text-xs" style={{ color: "#8a8d91" }}>
          By clicking Sign Up, you agree to our <a href="/terms" target="_blank" rel="noopener noreferrer" className="underline" style={{ color: "#1877f2" }}>Terms</a> and <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline" style={{ color: "#1877f2" }}>Privacy Policy</a>, including our <a href="/child-safety" target="_blank" rel="noopener noreferrer" className="underline" style={{ color: "#1877f2" }}>Child Safety Standards</a>.
        </p>

        <button
          type="submit"
          disabled={registerMutation.isPending || !ageDeclarationAccepted}
          className="w-full py-3 rounded-lg font-bold text-white text-lg transition-opacity hover:opacity-90 disabled:opacity-60"
          style={{ background: "#42b72a" }}
        >
          {registerMutation.isPending ? "Creating account…" : "Sign Up"}
        </button>

        <div className="text-center mt-1">
          <button
            type="button"
            onClick={onSwitchToLogin}
            className="text-sm font-medium"
            style={{ color: "#1877f2", background: "none", border: "none", cursor: "pointer" }}
          >
            Already have an account? Log in
          </button>
        </div>
      </form>
    </div>
  );
}
