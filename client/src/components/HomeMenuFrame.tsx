import { type ReactNode } from "react";
import { ArrowUpRight, Compass } from "lucide-react";
import { Link } from "wouter";
import "./home-menu.css";

type HomeMenuIdentity = {
  name: string | null;
  avatar: string | null;
};

/** Home-only desktop rail. Mobile discovery lives above the feed instead. */
export default function HomeMenuFrame({ children, identity }: { children: ReactNode; identity?: HomeMenuIdentity }) {
  const displayName = identity?.name?.trim() || "Your profile";
  const initials = displayName.split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();

  return (
    <aside className="ff-home-menu" aria-label="Your community">
      <Link href="/profile" className="ff-home-identity">
        <span className="ff-home-avatar">
          {identity?.avatar ? <img src={identity.avatar} alt="" /> : <span>{initials}</span>}
        </span>
        <span className="ff-home-identity-copy">
          <strong>{displayName}</strong>
          <span>View your profile</span>
        </span>
        <ArrowUpRight size={15} className="ff-home-identity-arrow" aria-hidden="true" />
      </Link>
      <div className="ff-home-menu-heading">
        <div className="ff-home-menu-title"><Compass size={15} aria-hidden="true" /><h2>Your community</h2></div>
      </div>
      <nav id="ff-home-shortcuts-content" className="ff-home-shortcuts" aria-label="Community shortcuts">{children}</nav>
      <footer className="ff-home-menu-footer">
        <div><Link href="/privacy">Privacy</Link><span aria-hidden="true">·</span><Link href="/terms">Terms</Link><span aria-hidden="true">·</span><Link href="/contact-support">Help</Link></div>
        <p>FacingFace · A little closer.</p>
      </footer>
    </aside>
  );
}
