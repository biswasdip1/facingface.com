import { useState } from "react";
import { Copy, Link2, Share2 } from "lucide-react";
import { toast } from "sonner";
import { getPostPath } from "@shared/postPermalink";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";

export default function PostLinkActions({ postId, text, shareCount, onShared, variant = "share" }: {
  postId: number; text: string | null; shareCount: number; onShared: () => void; variant?: "share" | "copy";
}) {
  const [manualLink, setManualLink] = useState<string | null>(null);
  const url = () => `${window.location.origin}${getPostPath(postId)}`;
  const copyLink = async () => {
    const link = url();
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Post link copied!");
      onShared();
    } catch {
      setManualLink(link);
    }
  };
  const share = async () => {
    if (!navigator.share) return copyLink();
    try {
      await navigator.share({ title: text?.slice(0, 60) || "FacingFace post", url: url() });
      onShared();
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setManualLink(url());
    }
  };
  return (
    <>
      {variant === "copy" ? (
        <button type="button" onClick={() => { void copyLink(); }} aria-label="Copy post URL" title="Copy this post's unique URL" className="ff-post-copy-url inline-flex shrink-0 items-center gap-1 rounded-md border border-border/70 bg-secondary/40 px-2 py-1 min-h-8 text-xs font-medium text-foreground hover:bg-secondary transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
          <Copy size={14} aria-hidden="true" /><span>Copy URL</span>
        </button>
      ) : <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className="flex items-center justify-center gap-1 flex-1 py-1.5 text-[10px] sm:text-xs font-normal text-muted-foreground hover:text-foreground transition-colors border-r border-border/30" aria-label="Share or copy post link" title="Share or copy post link">
            <Share2 size={18} /><span className="ff-post-action-label">Share</span>
            {shareCount > 0 && <span className="text-[10px] sm:text-xs font-semibold">{shareCount}</span>}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => { void share(); }}><Share2 size={16} />Share post</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => { void copyLink(); }}><Copy size={16} />Copy link</DropdownMenuItem>
          <DropdownMenuItem asChild><a href={getPostPath(postId)}><Link2 size={16} />Open post</a></DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>}
      <Dialog open={manualLink !== null} onOpenChange={open => { if (!open) setManualLink(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Copy post link</DialogTitle><DialogDescription>Select and copy this link to share this specific post.</DialogDescription></DialogHeader>
          <input aria-label="Post link" readOnly value={manualLink ?? ""} onFocus={event => event.currentTarget.select()} className="w-full min-w-0 rounded border border-border bg-background p-3 text-sm" />
        </DialogContent>
      </Dialog>
    </>
  );
}
