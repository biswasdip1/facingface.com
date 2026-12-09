import type { CSSProperties } from "react";

type DanceLiveIconProps = {
  size?: number;
  className?: string;
  style?: CSSProperties;
  strokeWidth?: number;
  color?: string;
};

/** The supplied dancer silhouette, tinted by the surrounding navigation state. */
export default function DanceLiveIcon({
  size = 21,
  className,
  style,
  color,
}: DanceLiveIconProps) {
  return (
    <span
      aria-hidden="true"
      className={className}
      data-dance-live-icon
      style={{
        display: "inline-block",
        width: size,
        height: size,
        flexShrink: 0,
        verticalAlign: "middle",
        backgroundColor: "currentColor",
        color,
        maskImage: 'url("/dance-live/dancer-icon.png")',
        maskSize: "contain",
        maskPosition: "center",
        maskRepeat: "no-repeat",
        WebkitMaskImage: 'url("/dance-live/dancer-icon.png")',
        WebkitMaskSize: "contain",
        WebkitMaskPosition: "center",
        WebkitMaskRepeat: "no-repeat",
        ...style,
      }}
    />
  );
}
