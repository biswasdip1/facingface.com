import { useLocation, Link } from "wouter";
import { Home, Users, MessageCircle, Bookmark, Phone, Clapperboard } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { useMobileNavigation } from "@/contexts/MobileNavigationContext";
import "./community-navigation.css";

// All six destinations remain available in the signed-in mobile dock.
const NAV_ITEMS = [
  { label: "Home", icon: Home, href: "/" },
  { label: "Friends", icon: Users, href: "/friends" },
  { label: "Messages", icon: MessageCircle, href: "/messages" },
  { label: "Saved", icon: Bookmark, href: "/saved" },
  { label: "Calls", icon: Phone, href: "/calls" },
  { label: "D&L", icon: Clapperboard, href: "/dance-live" },
];

export default function MobileBottomNav() {
  const [location] = useLocation();
  const { user } = useAuth();
  const { hidden } = useMobileNavigation();

  const { data: unreadMessages } = trpc.dm.unreadCount.useQuery(undefined, {
    enabled: !!user,
    refetchInterval: 30000,
  });
  const { data: friendPendingData } = trpc.friends.pendingCount.useQuery(undefined, {
    enabled: !!user,
    refetchInterval: 30000,
  });
  const { data: missedCallData } = trpc.callHistory.missedCount.useQuery(undefined, {
    enabled: !!user,
    refetchInterval: 30000,
  });

  if (!user) return null;

  // Keep open conversations full-screen; the Messages list still has its dock.
  const isOpenDirectConversation = location.startsWith("/messages") && new URLSearchParams(window.location.search).has("conv");
  if (isOpenDirectConversation) return null;

  const msgCount = (unreadMessages as { count?: number } | undefined)?.count ?? 0;
  const friendCount = friendPendingData?.count ?? 0;
  const missedCallCount = missedCallData?.count ?? 0;

  return (
    <nav
      aria-label="Mobile navigation"
      data-testid="mobile-bottom-navigation"
      data-scroll-hidden={hidden ? "true" : "false"}
      inert={hidden}
      className="ff-scroll-navigation ff-mobile-bottom-navigation ff-community-dock sm:hidden fixed bottom-0 left-0 right-0 z-50 safe-area-pb"
    >
      {NAV_ITEMS.map(({ label, icon: Icon, href }) => {
        const isActive = href === "/" ? location === "/" : location.startsWith(href);
        const badge =
          label === "Messages" && msgCount > 0 ? msgCount :
          label === "Friends" && friendCount > 0 ? friendCount :
          label === "Calls" && missedCallCount > 0 ? missedCallCount : null;
        const badgeDescription = label === "Calls" ? "missed" : label === "Friends" ? "pending requests" : "unread";
        const accessibleLabel = label === "D&L" ? "Dance & Live (D&L)" : badge !== null ? `${label}, ${badge} ${badgeDescription}` : label;
        const content = (
          <>
            <span className="ff-dock-icon" aria-hidden="true">
              <Icon size={21} strokeWidth={isActive ? 2.2 : 1.7} />
              {badge !== null && <span className="ff-dock-badge">{badge > 99 ? "99+" : badge}</span>}
            </span>
            <span className="ff-dock-label">{label}</span>
          </>
        );

        // Home keeps its existing scroll-to-top behavior when already selected.
        if (label === "Home") {
          return (
            <button
              key={href}
              type="button"
              aria-label={accessibleLabel}
              aria-current={isActive ? "page" : undefined}
              className="ff-dock-link"
              onClick={() => {
                if (isActive) window.scrollTo({ top: 0, behavior: "smooth" });
                else window.location.href = href;
              }}
            >
              {content}
            </button>
          );
        }

        return (
          <Link
            key={href}
            href={href}
            aria-label={accessibleLabel}
            aria-current={isActive ? "page" : undefined}
            className="ff-dock-link"
          >
            {content}
          </Link>
        );
      })}
    </nav>
  );
}
