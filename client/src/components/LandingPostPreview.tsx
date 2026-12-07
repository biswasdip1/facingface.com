import { useEffect, useRef, useState, type CSSProperties } from "react";
import { BadgeCheck, Globe2, Heart, MessageCircle, Pause, Play, ImageOff, LockKeyhole } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useThemeMode, type ThemeMode } from "@/contexts/ThemeModeContext";
import { LANDING_PREVIEW_REFRESH_MS, type LandingPreviewPost } from "@shared/landingPreview";
import { getLandingPreviewDurationSeconds } from "@shared/landingPreviewMotion";
import styles from "./LandingPostPreview.module.css";

// Same six themes as the signed-in header; choices recolour the landing and persist for sign-in.
const THEMES: { mode: ThemeMode; label: string; title: string; bg: string; fg: string; ring: string }[] = [
  { mode: "white", label: "W", title: "White", bg: "#ffffff", fg: "#111111", ring: "#cccccc" },
  { mode: "lightblue", label: "LB", title: "Light Blue", bg: "#d0e8f8", fg: "#0d2a40", ring: "#0d2a40" },
  { mode: "beige", label: "Be", title: "Soft Beige", bg: "#f5ede0", fg: "#3a2a18", ring: "#3a2a18" },
  { mode: "lightdark", label: "LD", title: "Light Dark", bg: "#383838", fg: "#e0e0e0", ring: "#e0e0e0" },
  { mode: "darkblue", label: "DB", title: "Dark Blue", bg: "#14243a", fg: "#ffffff", ring: "#ffffff" },
  { mode: "red", label: "R", title: "Red", bg: "#df202d", fg: "#ffffff", ring: "#ffffff" },
];
function PreviewImage({ url, kind }: NonNullable<LandingPreviewPost["image"]>) {
  const [failed, setFailed] = useState(false);
  const poster = kind === "video-poster";
  return <span className={styles.imageBox} data-testid="landing-preview-media" data-media-kind={kind}>
    {failed ? <span className={styles.imageUnavailable}><ImageOff size={22} aria-hidden="true" />Image unavailable</span> :
      <img src={url} alt={poster ? "Public video preview" : kind === "article" ? "Article featured image" : "Public post photo"} loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} onError={() => setFailed(true)} />}
    {poster && <span className={styles.videoLabel}><Play size={12} aria-hidden="true" />Video · sign in to watch</span>}
  </span>;
}

function CardContent({ post }: { post: LandingPreviewPost }) {
  return <>
    <span className={styles.authorLine}>
      {post.author.avatar ? <img className={styles.avatar} src={post.author.avatar} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} onError={event => { event.currentTarget.style.visibility = "hidden"; }} /> :
        <span className={styles.initial}>{post.author.name.charAt(0).toUpperCase()}</span>}
      <span className={styles.authorDetails}><span className={styles.authorName}>{post.author.name}{post.author.isVerified && <BadgeCheck size={15} aria-label="Verified badge" />}</span>
        <span className={styles.metadata}><Globe2 size={11} aria-hidden="true" />Public · <time dateTime={post.createdAt}>{new Date(post.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</time></span>
      </span>
      <LockKeyhole size={14} className={styles.cardLock} aria-hidden="true" />
    </span>
    {post.excerpt && <span className={styles.excerpt}>{post.excerpt}</span>}
    {post.image && <PreviewImage key={post.image.url} {...post.image} />}
    <span className={styles.cardActions}><span><Heart size={15} aria-hidden="true" />React</span><span><MessageCircle size={15} aria-hidden="true" />Comment</span><span className={styles.signInHint}>Sign in to join</span></span>
  </>;
}

export default function LandingPostPreview({ onRequestSignIn, suspend = false }: { onRequestSignIn: () => void; suspend?: boolean }) {
  const { visitorThemeMode, setThemeMode } = useThemeMode();
  const viewportRef = useRef<HTMLDivElement>(null);
  const sequenceRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [tabVisible, setTabVisible] = useState(document.visibilityState !== "hidden");
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [paused, setPaused] = useState(false);
  const [reading, setReading] = useState(false);
  const [duration, setDuration] = useState(() => getLandingPreviewDurationSeconds(0));
  const [sequenceHeight, setSequenceHeight] = useState(0);
  const [copyCount, setCopyCount] = useState(1);
  const stopped = paused || reading || suspend || reducedMotion || !visible || !tabVisible;
  const query = trpc.landing.preview.useQuery(undefined, {
    enabled: visible && tabVisible,
    refetchInterval: stopped ? false : LANDING_PREVIEW_REFRESH_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: !stopped,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const posts = query.data?.posts ?? [];
  const rolling = posts.length > 1 && !reducedMotion;

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const changed = () => setReducedMotion(media.matches);
    media.addEventListener("change", changed);
    const visibility = () => setTabVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", visibility);
    const node = viewportRef.current;
    const observer = "IntersectionObserver" in window ? new IntersectionObserver(entries => setVisible(entries[0]?.isIntersecting ?? false), { threshold: 0.05 }) : null;
    if (node && observer) observer.observe(node); else setVisible(true);
    return () => { media.removeEventListener("change", changed); document.removeEventListener("visibilitychange", visibility); observer?.disconnect(); };
  }, []);

  useEffect(() => {
    const node = sequenceRef.current;
    if (!node || !rolling) return;
    const measure = () => {
      const height = node.getBoundingClientRect().height;
      if (height <= 0) return;
      setSequenceHeight(height);
      setDuration(getLandingPreviewDurationSeconds(height));
      // Two short posts may be shorter than the viewport. Fill the remaining
      // space with decorative copies, not invented posts or extra API requests.
      setCopyCount(Math.max(1, Math.ceil((viewportRef.current?.clientHeight ?? height) / height)));
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    if (viewportRef.current) observer.observe(viewportRef.current);
    return () => observer.disconnect();
  }, [posts.length, rolling]);

  return <section className={styles.panel} aria-labelledby="landing-preview-title">
    <div className={styles.heading}>
      <div className={styles.titleRow}><h2 id="landing-preview-title"><span className={styles.dot} aria-hidden="true" />Happening on FacingFace</h2></div>
      <div className={styles.subheading}><p>A glimpse of the latest public conversations.</p>
        <div className={styles.controls}>
        <div className={styles.themes} role="group" aria-label="Theme">
          {THEMES.map(({ mode, label, title, bg, fg, ring }) => <button key={mode} type="button" className={styles.themeButton} aria-pressed={visitorThemeMode === mode} title={`${title} theme`} aria-label={`${title} theme`} onClick={() => setThemeMode(mode)} style={{ backgroundColor: bg, color: fg, borderColor: `${ring}55` }}>{label}</button>)}
        </div>
        <button type="button" className={styles.pauseButton} disabled={!posts.length || query.isError || reducedMotion} onClick={() => setPaused(value => !value)} aria-pressed={paused} aria-label={paused ? "Resume public previews" : "Pause public previews"}>
          {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}{paused ? "Resume" : "Pause"}
        </button>
        </div>
      </div>
    </div>
    <div ref={viewportRef} className={`${styles.viewport} ${!rolling ? styles.staticViewport : ""} ${!posts.length || query.isError ? styles.stateViewport : ""}`} data-testid="landing-preview-viewport"
      onMouseEnter={() => setReading(true)} onMouseLeave={() => setReading(false)}
      onFocusCapture={() => setReading(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setReading(false); }}
      onTouchStart={() => setPaused(true)} onWheel={() => setPaused(true)}
      onClick={posts.length ? onRequestSignIn : undefined}>
      {query.isError ? <div className={styles.empty} role="status"><Globe2 size={30} aria-hidden="true" /><h3>Public previews are temporarily unavailable.</h3><p>You can still sign in or create an account.</p><button type="button" onClick={event => { event.stopPropagation(); void query.refetch(); }}>Try again</button></div> :
        !query.data ? <div className={styles.empty} role="status"><Globe2 size={30} aria-hidden="true" /><h3>{visible ? "Loading public previews…" : "Public community previews"}</h3><p>Your sign-in form is ready to use.</p></div> :
          !posts.length ? <div className={styles.empty} role="status"><MessageCircle size={30} aria-hidden="true" /><h3>Your community starts with a conversation.</h3><p>No eligible public posts to preview right now. Sign in to share your voice.</p><button type="button" onClick={onRequestSignIn}>Join the conversation</button></div> :
            <div className={styles.track} data-testid="landing-preview-track" data-paused={stopped} data-preview-copies={copyCount} style={{ "--preview-duration": `${duration}s`, "--preview-distance": `${sequenceHeight}px`, animationPlayState: stopped ? "paused" : "running" } as CSSProperties} data-rolling={rolling}>
              <div ref={sequenceRef} className={styles.sequence}>
                {posts.map(post => <button key={post.id} type="button" className={styles.card} aria-label={`Sign in to view post by ${post.author.name}`} onClick={event => { event.stopPropagation(); onRequestSignIn(); }}><CardContent post={post} /></button>)}
              </div>
              {rolling && <div aria-hidden="true" inert>{Array.from({ length: copyCount }, (_, index) => <div key={index} className={styles.sequence}>{posts.map(post => <div key={post.id} className={styles.card}><CardContent post={post} /></div>)}</div>)}</div>}
            </div>}
    </div>
    <div className={styles.footer}><LockKeyhole size={14} aria-hidden="true" /><span>Sign in to open posts, react and comment.</span></div>
  </section>;
}
