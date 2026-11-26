import { useEffect, useRef, useState, type CSSProperties } from "react";
import { BadgeCheck, Globe2, Heart, MessageCircle, Pause, Play, ImageOff, LockKeyhole } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { LANDING_PREVIEW_REFRESH_MS, type LandingPreviewPost } from "@shared/landingPreview";
import styles from "./LandingPostPreview.module.css";

function PreviewImage({ url, poster }: { url: string; poster: boolean }) {
  const [failed, setFailed] = useState(false);
  return <span className={styles.imageBox}>
    {failed ? <span className={styles.imageUnavailable}><ImageOff size={22} aria-hidden="true" />Image unavailable</span> :
      <img src={url} alt={poster ? "Public video preview" : "Public post photo"} loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} onError={() => setFailed(true)} />}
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
    {post.image && <PreviewImage key={post.image.url} url={post.image.url} poster={post.image.kind === "video-poster"} />}
    <span className={styles.cardActions}><span><Heart size={15} aria-hidden="true" />React</span><span><MessageCircle size={15} aria-hidden="true" />Comment</span><span className={styles.signInHint}>Sign in to join</span></span>
  </>;
}

export default function LandingPostPreview({ onRequestSignIn, suspend = false }: { onRequestSignIn: () => void; suspend?: boolean }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const sequenceRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [tabVisible, setTabVisible] = useState(document.visibilityState !== "hidden");
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [paused, setPaused] = useState(false);
  const [reading, setReading] = useState(false);
  const [duration, setDuration] = useState(70);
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
    const measure = () => setDuration(Math.max(45, node.getBoundingClientRect().height / 15));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [posts.length, rolling]);

  return <section className={styles.panel} aria-labelledby="landing-preview-title">
    <div className={styles.heading}>
      <span className={styles.eyebrow}><span className={styles.dot} />A glimpse of the community</span>
      <h2 id="landing-preview-title">Happening on FacingFace</h2>
      <div className={styles.subheading}><p>Latest eligible public posts. Sign in to join the conversation.</p>
        <button type="button" className={styles.pauseButton} onClick={() => setPaused(value => !value)} aria-pressed={paused} aria-label={paused ? "Resume public previews" : "Pause public previews"}>
          {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}{paused ? "Resume" : "Pause"}
        </button>
      </div>
    </div>
    <div ref={viewportRef} className={`${styles.viewport} ${!rolling ? styles.staticViewport : ""}`} data-testid="landing-preview-viewport"
      onMouseEnter={() => setReading(true)} onMouseLeave={() => setReading(false)}
      onFocusCapture={() => setReading(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setReading(false); }}
      onTouchStart={() => setPaused(true)} onWheel={() => setPaused(true)}
      onClick={posts.length ? onRequestSignIn : undefined}>
      {query.isError ? <div className={styles.empty} role="status"><Globe2 size={30} aria-hidden="true" /><h3>Public previews are temporarily unavailable.</h3><p>You can still sign in or create an account.</p><button type="button" onClick={event => { event.stopPropagation(); void query.refetch(); }}>Try again</button></div> :
        !query.data ? <div className={styles.empty} role="status"><Globe2 size={30} aria-hidden="true" /><h3>{visible ? "Loading public previews…" : "Public community previews"}</h3><p>Your sign-in form is ready to use.</p></div> :
          !posts.length ? <div className={styles.empty} role="status"><MessageCircle size={30} aria-hidden="true" /><h3>Your community starts with a conversation.</h3><p>No eligible public posts to preview right now. Sign in to share your voice.</p><button type="button" onClick={onRequestSignIn}>Join the conversation</button></div> :
            <div className={styles.track} data-testid="landing-preview-track" data-paused={stopped} style={{ "--preview-duration": `${duration}s`, animationPlayState: stopped ? "paused" : "running" } as CSSProperties} data-rolling={rolling}>
              <div ref={sequenceRef} className={styles.sequence}>
                {posts.map(post => <button key={post.id} type="button" className={styles.card} aria-label={`Sign in to view post by ${post.author.name}`} onClick={event => { event.stopPropagation(); onRequestSignIn(); }}><CardContent post={post} /></button>)}
              </div>
              {rolling && <div className={styles.sequence} aria-hidden="true" inert>{posts.map(post => <div key={post.id} className={styles.card}><CardContent post={post} /></div>)}</div>}
            </div>}
    </div>
    <div className={styles.footer}><LockKeyhole size={14} aria-hidden="true" /><span>Public preview only. Profiles, reactions and comments require sign-in.</span></div>
  </section>;
}
