import { Link, useParams, useLocation, useSearch } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import PostCard from "@/components/PostCard";
import CommentSection from "@/components/CommentSection";
import { ArrowLeft, AlertCircle, ChevronLeft, ChevronRight, RotateCcw, Tag, X, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import Landing from "./Landing";
import NavBar from "@/components/NavBar";

type FocusedMediaData = {
  author: Parameters<typeof PostCard>[0]["author"] | null;
  likeCount: number;
  commentCount: number;
  resharedAuthor: Parameters<typeof PostCard>[0]["resharedAuthor"];
};

type TaggedPerson = { id: number; name: string };

function parseTaggedPeople(value: string | null | undefined): TaggedPerson[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((person): person is TaggedPerson => (
      typeof person === "object" && person !== null &&
      typeof (person as TaggedPerson).id === "number" &&
      typeof (person as TaggedPerson).name === "string"
    ));
  } catch {
    return [];
  }
}

export default function PostDetail() {
  const params = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const search = useSearch();
  const { user, loading: authLoading } = useAuth();
  const postId = Number(params.id);
  const [guestSignIn, setGuestSignIn] = useState(false);
  const validPostId = /^[1-9]\d*$/.test(params.id ?? "") && Number.isSafeInteger(postId);

  const { data, isLoading, error } = trpc.posts.getById.useQuery(
    { postId, pageOnly: !user },
    { enabled: validPostId && !authLoading }
  );

  // A media query is added only when a photo/video on the wall is clicked.
  // The ordinary /post/:id link remains a conventional post detail page.
  const requestedMediaIndex = useMemo(() => {
    const value = new URLSearchParams(search).get("media");
    if (value === null || !/^\d+$/.test(value)) return null;
    return Number(value);
  }, [search]);

  const postIds = useMemo(() => (data?.post ? [data.post.id] : []), [data?.post?.id]);
  const { data: likedIds } = trpc.posts.getLikedPostIds.useQuery(
    { postIds },
    { enabled: !!user && postIds.length > 0 }
  );

  if (!user && guestSignIn) return <Landing />;

  if (!validPostId) {
    return <ErrorState message="Invalid post ID." />;
  }

  if (authLoading || isLoading) {
    return (
      <div className="min-h-screen pt-16 flex items-center justify-center" style={{ backgroundColor: "var(--its-bg)" }}>
        <div className="w-8 h-8 border-2 border-t-transparent rounded-full animate-spin" style={{ borderColor: "var(--its-text-muted)", borderTopColor: "transparent" }} />
      </div>
    );
  }

  if (error || !data) {
    if (!user && !error) return <Landing />;
    return <ErrorState message="This post is unavailable. It may be private, removed or unpublished." />;
  }

  const { post, page, author: accountAuthor, likeCount, commentCount, resharedPost, resharedAuthor } = data;
  const author = page ? { id: post.authorId, name: page.name, avatar: page.logo, isVerified: false } : accountAuthor;
  const backPath = page ? `/p/${page.handle}` : "/";
  const authorHref = page ? backPath : undefined;
  const isLiked = likedIds?.includes(post.id) ?? false;
  const typedPost = post as Parameters<typeof PostCard>[0]["post"];
  const typedResharedPost = resharedPost as Parameters<typeof PostCard>[0]["resharedPost"];
  const hasFocusedMedia = requestedMediaIndex !== null && (
    (post.mediaType === "image" && Boolean(post.mediaUrl)) ||
    (post.mediaType === "video" && Boolean(post.mediaUrl))
  );

  if (hasFocusedMedia) {
    return (
      <FocusedMediaPostView
        data={{ ...data, author } as FocusedMediaData}
        authorHref={authorHref}
        readOnly={!user}
        onRequestSignIn={() => setGuestSignIn(true)}
        post={typedPost}
        resharedPost={typedResharedPost}
        isLiked={isLiked}
        requestedMediaIndex={requestedMediaIndex ?? 0}
        onClose={() => navigate(`/post/${post.id}`)}
        onDelete={() => navigate(backPath)}
        onSelectPhoto={(mediaIndex) => navigate(`/post/${post.id}?media=${mediaIndex}`)}
      />
    );
  }

  return (
    <div className="min-h-screen pt-16" style={{ backgroundColor: "var(--its-bg)", color: "var(--its-text-primary)" }}>
      {!user && <NavBar />}
      <div className="max-w-2xl mx-auto px-4 py-6">
        <button
          onClick={() => navigate(backPath)}
          className="flex items-center gap-2 mb-5 text-sm font-medium transition-colors"
          style={{ color: "var(--its-text-muted)" }}
          onMouseEnter={(event) => (event.currentTarget.style.color = "var(--its-text-primary)")}
          onMouseLeave={(event) => (event.currentTarget.style.color = "var(--its-text-muted)")}
        >
          <ArrowLeft size={18} />
          {page ? "Back to Page" : "Back to Feed"}
        </button>

        <PostCard
          key={post.id}
          post={typedPost}
          authorHref={authorHref}
          readOnly={!user}
          onRequestSignIn={() => setGuestSignIn(true)}
          initialExpanded
          author={author ?? undefined}
          likeCount={likeCount}
          commentCount={commentCount}
          isLiked={isLiked}
          onDelete={() => navigate(backPath)}
          initialCommentsOpen
          resharedPost={typedResharedPost}
          resharedAuthor={resharedAuthor}
        />

      </div>
    </div>
  );
}

function FocusedMediaPostView({
  readOnly,
  onRequestSignIn,
  authorHref,
  data,
  post,
  resharedPost,
  isLiked,
  requestedMediaIndex,
  onClose,
  onDelete,
  onSelectPhoto,
}: {
  data: FocusedMediaData;
  authorHref?: string;
  readOnly: boolean;
  onRequestSignIn: () => void;
  post: Parameters<typeof PostCard>[0]["post"];
  resharedPost: Parameters<typeof PostCard>[0]["resharedPost"];
  isLiked: boolean;
  requestedMediaIndex: number;
  onClose: () => void;
  onDelete: () => void;
  onSelectPhoto: (mediaIndex: number) => void;
}) {
  const { author, likeCount, commentCount, resharedAuthor } = data;
  const photos = [post.mediaUrl, post.photo2Url, post.photo3Url].filter(Boolean) as string[];
  const captions = [post.photo1Caption, post.photo2Caption, post.photo3Caption];
  const altTexts = [post.photo1Alt, post.photo2Alt, post.photo3Alt];
  const photoIndex = Math.min(Math.max(0, requestedMediaIndex), Math.max(0, photos.length - 1));
  const currentPhoto = photos[photoIndex];
  const isPhotoPost = post.mediaType === "image" && Boolean(currentPhoto);
  const taggedPeople = parseTaggedPeople(post.taggedPeople);
  const [zoom, setZoom] = useState(1);
  const [showTags, setShowTags] = useState(false);

  useEffect(() => {
    setZoom(1);
  }, [currentPhoto]);

  const previousPhoto = () => onSelectPhoto((photoIndex - 1 + photos.length) % photos.length);
  const nextPhoto = () => onSelectPhoto((photoIndex + 1) % photos.length);

  return (
    <main className="min-h-screen pt-16" style={{ backgroundColor: "var(--its-surface-alt)" }} aria-label="Focused media post">
      <div className="fixed top-20 left-3 z-50">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-2 rounded-full border px-3 py-2 text-sm font-semibold shadow-lg transition-colors hover:brightness-110 focus:outline-none focus:ring-2"
          style={{ backgroundColor: "var(--its-surface)", borderColor: "var(--its-border)", color: "var(--its-text-primary)", outlineColor: "var(--its-border)" }}
          aria-label="Close focused post view"
        >
          <X size={18} />
          Close
        </button>
      </div>

      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-[1600px] flex-col lg:flex-row" style={{ backgroundColor: "var(--its-surface-alt)" }}>
        <section className="relative flex min-h-[48vh] flex-1 items-center justify-center overflow-hidden px-3 pb-4 pt-14 lg:min-h-[calc(100vh-4rem)] lg:px-8 lg:py-10" style={{ backgroundColor: "var(--its-surface-alt)" }}>
          {isPhotoPost && (
            <div className="absolute right-3 top-3 z-20 flex items-center gap-2 sm:right-5 sm:top-5">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowTags((current) => !current)}
                  className="flex h-10 w-10 items-center justify-center rounded-full border shadow-lg transition-colors hover:brightness-110 focus:outline-none focus:ring-2"
                  style={{ backgroundColor: showTags ? "var(--its-surface-hover)" : "var(--its-surface)", borderColor: "var(--its-border)", color: "var(--its-text-primary)", outlineColor: "var(--its-border)" }}
                  aria-label="View people tagged in this post"
                  aria-expanded={showTags}
                  title="Tagged people"
                >
                  <Tag size={19} />
                </button>
                {showTags && (
                  <div className="absolute right-0 top-12 w-60 rounded-lg border p-3 text-sm shadow-2xl" style={{ backgroundColor: "var(--its-surface)", borderColor: "var(--its-border)", color: "var(--its-text-primary)" }}>
                    <p className="mb-2 text-xs font-bold uppercase tracking-wide" style={{ color: "var(--its-text-muted)" }}>Tagged people</p>
                    {taggedPeople.length > 0 ? (
                      <div className="space-y-1">
                        {taggedPeople.map((person) => (
                          <Link key={person.id} href={`/profile/${person.id}`} className="block rounded px-2 py-1.5 font-semibold no-underline transition-colors hover:brightness-110 hover:underline" style={{ color: "var(--its-text-primary)" }}>
                            {person.name}
                          </Link>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs leading-relaxed" style={{ color: "var(--its-text-secondary)" }}>No people have been tagged in this post.</p>
                    )}
                  </div>
                )}
              </div>
              <div className="flex overflow-hidden rounded-full border shadow-lg" style={{ backgroundColor: "var(--its-surface)", borderColor: "var(--its-border)" }}>
                <button
                  type="button"
                  onClick={() => setZoom((current) => Math.max(1, Number((current - 0.25).toFixed(2))))}
                  disabled={zoom <= 1}
                  className="flex h-10 w-10 items-center justify-center transition-colors hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-inset"
                  style={{ color: "var(--its-text-primary)", outlineColor: "var(--its-border)" }}
                  aria-label="Zoom out"
                  title="Zoom out"
                >
                  <ZoomOut size={19} />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((current) => Math.min(3, Number((current + 0.25).toFixed(2))))}
                  disabled={zoom >= 3}
                  className="flex h-10 w-10 items-center justify-center border-l transition-colors hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-inset"
                  style={{ borderColor: "var(--its-border)", color: "var(--its-text-primary)", outlineColor: "var(--its-border)" }}
                  aria-label="Zoom in"
                  title="Zoom in"
                >
                  <ZoomIn size={19} />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  disabled={zoom === 1}
                  className="flex h-10 w-10 items-center justify-center border-l transition-colors hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-inset"
                  style={{ borderColor: "var(--its-border)", color: "var(--its-text-primary)", outlineColor: "var(--its-border)" }}
                  aria-label="Reset photo zoom"
                  title="Reset zoom"
                >
                  <RotateCcw size={17} />
                </button>
              </div>
              <span className="sr-only" aria-live="polite">Photo zoom {Math.round(zoom * 100)} percent</span>
            </div>
          )}
          {isPhotoPost ? (
            <>
              <img
                src={currentPhoto}
                alt={altTexts[photoIndex] ?? captions[photoIndex] ?? `Photo ${photoIndex + 1}`}
                className="max-h-[64vh] max-w-full select-none object-contain shadow-2xl lg:max-h-[calc(100vh-9rem)]"
                style={{ transform: `scale(${zoom})`, transition: "transform 180ms cubic-bezier(0.23, 1, 0.32, 1)" }}
              />
              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={previousPhoto}
                    className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full border p-3 shadow-lg transition-colors hover:brightness-110 focus:outline-none focus:ring-2"
                    style={{ backgroundColor: "var(--its-surface)", borderColor: "var(--its-border)", color: "var(--its-text-primary)", outlineColor: "var(--its-border)" }}
                    aria-label="Previous photo"
                  >
                    <ChevronLeft size={24} />
                  </button>
                  <button
                    type="button"
                    onClick={nextPhoto}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full border p-3 shadow-lg transition-colors hover:brightness-110 focus:outline-none focus:ring-2"
                    style={{ backgroundColor: "var(--its-surface)", borderColor: "var(--its-border)", color: "var(--its-text-primary)", outlineColor: "var(--its-border)" }}
                    aria-label="Next photo"
                  >
                    <ChevronRight size={24} />
                  </button>
                  <div className="absolute bottom-4 rounded-full border px-3 py-1 text-xs font-semibold shadow-lg" style={{ backgroundColor: "var(--its-surface)", borderColor: "var(--its-border)", color: "var(--its-text-primary)" }}>
                    {photoIndex + 1} / {photos.length}
                  </div>
                </>
              )}
              {captions[photoIndex] && (
                <p className="absolute bottom-5 left-1/2 max-w-[85%] -translate-x-1/2 rounded border px-3 py-2 text-center text-sm shadow-lg" style={{ backgroundColor: "var(--its-surface)", borderColor: "var(--its-border)", color: "var(--its-text-primary)" }}>
                  {captions[photoIndex]}
                </p>
              )}
            </>
          ) : (
            <video
              src={post.mediaUrl ?? undefined}
              poster={post.videoPosterUrl ?? undefined}
              controls
              autoPlay
              playsInline
              className="max-h-[64vh] max-w-full shadow-2xl lg:max-h-[calc(100vh-9rem)]"
              style={{ backgroundColor: "var(--its-surface-alt)" }}
            />
          )}
        </section>

        <aside className="w-full lg:w-[460px] lg:max-h-[calc(100vh-4rem)] lg:overflow-y-auto" style={{ backgroundColor: "var(--its-surface)", color: "var(--its-text-primary)", borderColor: "var(--its-border)" }}>
          <div className="px-4 py-2 sm:px-5">
            <PostCard
              post={post}
              authorHref={authorHref}
              readOnly={readOnly}
              onRequestSignIn={onRequestSignIn}
              initialExpanded
              author={author ?? undefined}
              likeCount={likeCount}
              commentCount={commentCount}
              isLiked={isLiked}
              onDelete={onDelete}
              resharedPost={resharedPost}
              resharedAuthor={resharedAuthor}
              hideMedia
              initialCommentsOpen
            />
          </div>
        </aside>
      </div>
    </main>
  );
}

function ErrorState({ message }: { message: string }) {
  const [, navigate] = useLocation();
  return (
    <div className="min-h-screen pt-16 flex items-center justify-center" style={{ backgroundColor: "var(--its-bg)" }}>
      <div className="text-center">
        <AlertCircle size={48} className="mx-auto mb-4 opacity-30" style={{ color: "var(--its-text-muted)" }} />
        <p className="text-lg font-semibold mb-2" style={{ color: "var(--its-text-primary)" }}>{message}</p>
        <button
          onClick={() => navigate("/")}
          className="mt-4 px-5 py-2.5 rounded-lg text-sm font-semibold"
          style={{ backgroundColor: "var(--its-text-primary)", color: "var(--its-bg)" }}
        >
          Go to Feed
        </button>
      </div>
    </div>
  );
}
