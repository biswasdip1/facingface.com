import React, { useState, useRef, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { Toaster } from "@/components/ui/sonner";
import { toast } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch, useLocation } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { ThemeModeProvider } from "./contexts/ThemeModeContext";
import { MobileNavigationProvider } from "./contexts/MobileNavigationContext";
import { useAuth } from "./_core/hooks/useAuth";
import Landing from "./pages/Landing";
import Feed from "./pages/Feed";
import Profile from "./pages/Profile";
import Notifications from "./pages/Notifications";
import NavBar from "./components/NavBar";
import VerifyEmail from "./pages/VerifyEmail";
import CheckYourEmail from "./pages/CheckYourEmail";
import Friends from "./pages/Friends";
import Messages from "./pages/Messages";
import Messenger from "./pages/Messenger";
import Calls from "./pages/Calls";
import GroupChat from "./pages/GroupChat";
import GroupCall from "./pages/GroupCall";
import Admin from "./pages/Admin";
import AdminStopStreams from "./pages/AdminStopStreams";
import PostDetail from "./pages/PostDetail";
import SearchPage from "./pages/SearchPage";
import HashtagPage from "./pages/HashtagPage";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Security from "./pages/Security";
import BlockedUsers from "./pages/BlockedUsers";
import SubscriptionPage, { SubscriptionSuccessPage } from "./pages/Subscription";
import SubscriptionTiers from "./pages/SubscriptionTiers";
import MobileBottomNav from "./components/MobileBottomNav";
import { NetworkStatusBanner } from "./components/NetworkStatusBanner";
import SavedPage from "./pages/Saved";
import ContactSupport from "./pages/ContactSupport";
import ScheduledPage from "./pages/Scheduled";
import TrendingPage from "./pages/Trending";
import AboutPage from "./pages/About";
import HelpPage from "./pages/Help";
import PrivacyPage from "./pages/Privacy";
import TermsPage from "./pages/Terms";
import ChildSafetyPage from "./pages/ChildSafety";
import AdvertisingPage from "./pages/Advertising";
import CookiesPage from "./pages/Cookies";
import PagesPage from "./pages/Pages";
import PageView from "./pages/PageView";
import GroupsPage from "./pages/Groups";
import GroupView from "./pages/GroupView";
import Shop from "./pages/Shop";
import ShopCreateListing from "./pages/ShopCreateListing";
import ShopListingDetail from "./pages/ShopListingDetail";
import ShopMyListings from "./pages/ShopMyListings";
import BirthdaysPage from "./pages/Birthdays";
import EventsPage from "./pages/Events";
import Reels, { ReelShareCard } from "./pages/Reels";
import DanceLive from "./pages/DanceLive";
import CallModal from "./components/CallModal";
import WebsiteNoticePopup from "./components/WebsiteNoticePopup";
import FloatingChatManager from "./components/FloatingChatManager";
import MemberCard from "./pages/MemberCard";
import SharedMemberCard from "./pages/SharedMemberCard";
import GroupCallInvitation, { isCallInvitation } from "./components/GroupCallInvitation";
import { isFreeNativeEdition } from "./_core/nativeIntegration";
import NativePurchasesUnavailable from "./components/NativePurchasesUnavailable";
import DeleteAccountInfo from "./pages/DeleteAccountInfo";
import DeleteDataInfo from "./pages/DeleteDataInfo";
import "./components/community-design.css";
import "./components/community-themes.css";
import "./components/post-action-labels.css";

/** Root variables also reach portalled dialogs; visitor pages keep their theme. */
function CommunityDesignScope() {
  const { user } = useAuth();
  useEffect(() => {
    if (user) document.documentElement.dataset.ffExperience = "member";
    else delete document.documentElement.dataset.ffExperience;
    return () => { delete document.documentElement.dataset.ffExperience; };
  }, [user?.id]);
  return null;
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="flex gap-1">
            <span className="its-accent-lg" />
            <span className="its-accent-lg" style={{ opacity: 0.4 }} />
            <span className="its-accent-lg" style={{ opacity: 0.2 }} />
          </div>
          <p className="text-xs font-bold tracking-widest uppercase text-foreground">Loading</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <><Landing /><WebsiteNoticePopup scope="visitor" /></>;
  }

  return <>{children}</>;
}

function AppLayout() {
  const { user } = useAuth();
  const [location, navigate] = useLocation();
  const isOpenMobileConversation = location.startsWith("/messages") && new URLSearchParams(window.location.search).has("conv");

  // ── Global incoming call state ─────────────────────────────────────────────
  const [globalIncomingCall, setGlobalIncomingCall] = useState<{
    peerId: number;
    peerName: string;
    peerAvatar?: string | null;
    isVideo: boolean;
    offer: RTCSessionDescriptionInit;
    incomingCandidates: RTCIceCandidateInit[];
  } | null>(null);
  const globalSocketRef = useRef<any>(null);
  const pushSubscribeMutation = trpc.push.subscribe.useMutation();
  const updatePresenceMutation = trpc.dm.updatePresence.useMutation();
  const { data: vapidData } = trpc.push.vapidPublicKey.useQuery(undefined, { enabled: !!user });

  // Track normal authenticated browsing as activity. Previously this timestamp
  // was refreshed only in message screens, which could wrongly classify active
  // members as inactive for email reminders.
  useEffect(() => {
    if (!user) return;
    const touchPresence = () => updatePresenceMutation.mutate();
    touchPresence();
    const interval = window.setInterval(touchPresence, 5 * 60 * 1000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") touchPresence();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [user?.id]);

  // Register service worker + subscribe to Web Push on login
  useEffect(() => {
    if (!user || !vapidData?.key) return;
    const vapidKey = vapidData.key;
    if (!vapidKey || !("serviceWorker" in navigator) || !("PushManager" in window)) return;
    (async () => {
      try {
        const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        await navigator.serviceWorker.ready;
        const existingSub = await reg.pushManager.getSubscription();
        if (existingSub) {
          const k = existingSub.getKey("p256dh");
          const a = existingSub.getKey("auth");
          if (k && a) {
            pushSubscribeMutation.mutate({
              endpoint: existingSub.endpoint,
              p256dh: btoa(String.fromCharCode(...Array.from(new Uint8Array(k)))),
              auth: btoa(String.fromCharCode(...Array.from(new Uint8Array(a)))),
            });
          }
          return;
        }
        const permission = await Notification.requestPermission();
        if (permission !== "granted") return;
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: vapidKey,
        });
        const k = sub.getKey("p256dh");
        const a = sub.getKey("auth");
        if (k && a) {
          pushSubscribeMutation.mutate({
            endpoint: sub.endpoint,
            p256dh: btoa(String.fromCharCode(...Array.from(new Uint8Array(k)))),
            auth: btoa(String.fromCharCode(...Array.from(new Uint8Array(a)))),
          });
        }
      } catch (err) {
        console.warn("[Push] Service worker registration failed:", err);
      }
    })();
  }, [user?.id, vapidData?.key]);

  // Connect a global Socket.IO listener so incoming calls ring on any page.
  // When the user is on /messages, that page has its own socket — we skip here
  // to avoid double-answering.
  useEffect(() => {
    if (!user) return;
    import("socket.io-client")
      .then(({ io }) => {
        const socket = io(window.location.origin, {
          path: "/api/socket.io",
          query: { userId: user.id },
        });
        globalSocketRef.current = socket;

        socket.on("call:group-invitation", (payload: unknown) => {
          if (!isCallInvitation(payload)) return;
          window.dispatchEvent(new CustomEvent("facingface:group-call-invitation", { detail: payload }));
        });

        socket.on("post:friend-created", (payload: {
          postId?: number;
          authorId?: number;
          authorName?: string;
          authorAvatar?: string | null;
          audience?: "public" | "private";
        }) => {
          // The server selects accepted friends only and sends no post content.
          // The direct post route performs its own authorization before display.
          if (!Number.isInteger(payload?.postId) || !Number.isInteger(payload?.authorId) || payload.authorId === user.id) return;
          const authorName = typeof payload.authorName === "string" && payload.authorName.trim() ? payload.authorName.trim() : "A friend";
          toast.custom((toastId) => (
            <button
              type="button"
              onClick={() => { toast.dismiss(toastId); navigate(`/post/${payload.postId}`); }}
              className="pointer-events-auto flex w-[min(92vw,390px)] items-center gap-3 rounded-xl border border-blue-300 bg-blue-600 px-3 py-3 text-left text-white shadow-2xl transition-transform hover:scale-[1.01] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              aria-label={`Open ${authorName}'s new post`}
            >
              {payload.authorAvatar ? (
                <img src={payload.authorAvatar} alt="" className="h-10 w-10 shrink-0 rounded-full border-2 border-white/80 object-cover" />
              ) : (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-white/80 bg-white/20 text-sm font-black">{authorName.charAt(0).toUpperCase()}</span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold">{authorName} posted something new</span>
                <span className="mt-0.5 block text-xs text-white/85">Tap to view</span>
              </span>
              <span className="shrink-0 rounded-md bg-white px-2.5 py-1.5 text-xs font-bold text-blue-700">View</span>
            </button>
          ), { duration: 8000 });
        });

        socket.on("dm:refresh", (payload: { conversationId?: number }) => {
          if (Number.isInteger(payload?.conversationId) && (payload.conversationId ?? 0) > 0) {
            window.dispatchEvent(new CustomEvent("facingface:dm-refresh", { detail: { conversationId: payload.conversationId } }));
          }
        });

        socket.on(
          "call:offer",
          ({
            from,
            fromName,
            fromAvatar,
            offer,
            isVideo,
          }: {
            from: number;
            fromName: string;
            fromAvatar?: string;
            offer: RTCSessionDescriptionInit;
            isVideo: boolean;
          }) => {
            // Messages.tsx handles its own incoming calls
            if (window.location.pathname.startsWith("/messages")) return;
            setGlobalIncomingCall({
              peerId: from,
              peerName: fromName,
              peerAvatar: fromAvatar ?? null,
              isVideo,
              offer,
              incomingCandidates: [],
            });
          }
        );
        socket.on("call:ice", ({ from, candidate }: { from?: number; candidate?: RTCIceCandidateInit }) => {
          if (!candidate || window.location.pathname.startsWith("/messages")) return;
          setGlobalIncomingCall((current) => {
            if (!current || current.peerId !== from) return current;
            return { ...current, incomingCandidates: [...current.incomingCandidates, candidate] };
          });
        });
      })
      .catch(() => {});

    return () => {
      globalSocketRef.current?.disconnect();
      globalSocketRef.current = null;
    };
  }, [user?.id, navigate]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Global incoming call overlay — visible on any page except /messages */}
      {globalIncomingCall && (
        <CallModal
          peerId={globalIncomingCall.peerId}
          peerName={globalIncomingCall.peerName}
          peerAvatar={globalIncomingCall.peerAvatar}
          isVideo={globalIncomingCall.isVideo}
          incomingOffer={globalIncomingCall.offer}
          incomingCandidates={globalIncomingCall.incomingCandidates}
          socketRef={globalSocketRef}
          onClose={() => setGlobalIncomingCall(null)}
        />
      )}
      <GroupCallInvitation />
      <WebsiteNoticePopup scope="member" userId={user?.id} />
      <FloatingChatManager />
      <NetworkStatusBanner />
      <NavBar />
      <MobileBottomNav />
      <main className={isOpenMobileConversation ? "pt-16 sm:pb-0" : "ff-mobile-page-content pt-16 pb-16 sm:pb-0"}>
        <Switch>
          <Route path="/" component={Feed} />
          <Route path="/profile/:id?" component={Profile} />
          <Route path="/member-card" component={MemberCard} />
          <Route path="/notifications" component={Notifications} />
          <Route path="/friends" component={Friends} />
          <Route path="/messages" component={Messages} />
          <Route path="/calls" component={Calls} />
          <Route path="/groups" component={GroupChat} />
          <Route path="/calls/group/:roomId" component={GroupCall} />
          <Route path="/admin" component={Admin} />
          <Route path="/admin-stop-streams" component={AdminStopStreams} />
          <Route path="/post/:id" component={PostDetail} />
          <Route path="/search" component={SearchPage} />
          <Route path="/forgot-password" component={ForgotPassword} />
          <Route path="/reset-password" component={ResetPassword} />
          <Route path="/tag/:tag" component={HashtagPage} />
          <Route path="/security" component={Security} />
          <Route path="/blocked-users" component={BlockedUsers} />
          <Route path="/subscription/success" component={SubscriptionSuccessPage} />
          <Route path="/subscription-tiers" component={SubscriptionTiers} />
          <Route path="/subscription" component={SubscriptionPage} />
          <Route path="/dance-live" component={DanceLive} />
          <Route path="/reels" component={Reels} />
          <Route path="/reels/:id">
            {(params: { id?: string }) => <ReelShareCard reelId={parseInt(params.id ?? "0")} />}
          </Route>
          <Route path="/saved" component={SavedPage} />
          <Route path="/contact-support" component={ContactSupport} />
          <Route path="/scheduled" component={ScheduledPage} />
          <Route path="/trending" component={TrendingPage} />
          <Route path="/p" component={PagesPage} />
          <Route path="/p/:handle" component={PageView} />
          <Route path="/g" component={GroupsPage} />
          <Route path="/g/:handle" component={GroupView} />
          <Route path="/shop/new" component={ShopCreateListing} />
          <Route path="/shop/my" component={ShopMyListings} />
          <Route path="/shop/:id" component={ShopListingDetail} />
          <Route path="/shop" component={Shop} />
          <Route path="/birthdays" component={BirthdaysPage} />
          <Route path="/events" component={EventsPage} />
          <Route path="/404" component={NotFound} />
          <Route component={NotFound} />
        </Switch>
      </main>
    </div>
  );
}

function Router() {
  // These pages must be accessible without a session
  // Subscribe here as well as inside each Switch: leaving a public card must
  // select the normal app layout, not stay in the card-only fallback route.
  const [path] = useLocation();
  const { user, loading } = useAuth();
  const host = window.location.hostname.toLowerCase();
  const isMessengerHost = host === "chat.facingface.com" || (host.startsWith("chat.") && !host.includes("localhost"));
  if (isFreeNativeEdition() && path.startsWith("/subscription")) return <NativePurchasesUnavailable />;
  if (path.startsWith("/member/")) return <Switch><Route path="/member/:linkId" component={SharedMemberCard} /><Route component={NotFound} /></Switch>;
  if (path === "/forgot-password") return <ForgotPassword />;
  if (path === "/reset-password") return <ResetPassword />;
  if (path === "/verify-email") return <VerifyEmail />;
  if (path === "/check-your-email") return <CheckYourEmail />;
  if (path === "/about") return <AboutPage />;
  if (path === "/help") return <HelpPage />;
  if (path === "/privacy") return <PrivacyPage />;
  if (path === "/delete-account") return <DeleteAccountInfo />;
  if (path === "/delete-data") return <DeleteDataInfo />;
  if (path === "/terms") return <TermsPage />;
  if (path === "/child-safety" || path === "/child-safety/") return <ChildSafetyPage />;
  if (path === "/advertising") return <AdvertisingPage />;
  if (path === "/cookies") return <CookiesPage />;
  // Public Page permalinks bypass the Feed gate; PostDetail requests Page-only
  // data for visitors and retains the sign-in gate for personal Feed posts.
  if (path.startsWith("/post/") && !user && !loading) {
    return <Switch><Route path="/post/:id" component={PostDetail} /><Route component={NotFound} /></Switch>;
  }
  // Organisation Pages are public — visible to anyone without login
  if (path === "/p" || path.startsWith("/p/")) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <NavBar />
        <main className="pt-16">
          <Switch>
            <Route path="/p" component={PagesPage} />
            <Route path="/p/:handle" component={PageView} />
            <Route path="/g" component={GroupsPage} />
            <Route path="/g/:handle" component={GroupView} />
          </Switch>
        </main>
      </div>
    );
  }

  if (isMessengerHost) {
    return (
      <AuthGate>
        <Messenger />
      </AuthGate>
    );
  }

  return (
    <AuthGate>
      <AppLayout />
    </AuthGate>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeModeProvider>
        <ThemeProvider defaultTheme="light">
          <TooltipProvider>
            <Toaster />
            <CommunityDesignScope />
            <MobileNavigationProvider><Router /></MobileNavigationProvider>
          </TooltipProvider>
        </ThemeProvider>
      </ThemeModeProvider>
    </ErrorBoundary>
  );
}

export default App;
