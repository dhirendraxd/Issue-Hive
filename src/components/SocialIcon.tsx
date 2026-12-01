import { Icon } from "@iconify/react";

type SocialPlatform = "github" | "x" | "linkedin" | "instagram";

const icons: Record<SocialPlatform, string> = {
  github: "simple-icons:github",
  x: "simple-icons:x",
  linkedin: "simple-icons:linkedin",
  instagram: "simple-icons:instagram",
};

interface SocialIconProps {
  platform: SocialPlatform;
  className?: string;
}

export default function SocialIcon({ platform, className = "h-4 w-4" }: SocialIconProps) {
  return (
    <Icon
      icon={icons[platform]}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    />
  );
}
