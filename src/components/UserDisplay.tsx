import { useUserProfile } from '@/hooks/use-user-profile';
import UserAvatar from './UserAvatar';
import { Link } from 'react-router-dom';
import { CheckCircle } from '@/components/icons/IconifyIcons';

interface UserDisplayProps {
  userId: string;
  photoURL?: string | null;
  fallbackName?: string | null;
  anonymous?: boolean;
  showLink?: boolean;
  className?: string;
  avatarClassName?: string;
  showAvatar?: boolean;
}

/**
 * Component that fetches and displays current user profile data
 * Always shows the most up-to-date display name from Firestore
 */
export default function UserDisplay({
  userId,
  photoURL,
  fallbackName,
  anonymous = false,
  showLink = true,
  className = '',
  avatarClassName = 'h-10 w-10',
  showAvatar = true,
}: UserDisplayProps) {
  const { data: userProfile } = useUserProfile(userId);
  
  const displayName = userProfile?.displayName || fallbackName || 'Anonymous';
  
  const avatarElement = showAvatar ? (
    <UserAvatar
      photoURL={photoURL}
      userId={userId}
      displayName={displayName}
      className={avatarClassName}
    />
  ) : null;
  
  if (anonymous || !showLink) {
    return (
      <div className={className}>
        {avatarElement}
      </div>
    );
  }
  
  return (
    <Link to={`/u/${userId}`} onClick={(e) => e.stopPropagation()} className={className}>
      {avatarElement}
    </Link>
  );
}

/**
 * Just the display name text, fetched from current profile
 */
export function UserDisplayName({
  userId,
  fallbackName,
  className = 'text-sm font-medium truncate',
  anonymous = false,
}: {
  userId: string;
  fallbackName?: string | null;
  className?: string;
  anonymous?: boolean;
}) {
  const { data: userProfile } = useUserProfile(userId);
  const displayName = userProfile?.displayName || fallbackName || 'Anonymous';
  
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <span className={className}>{displayName}</span>
      {!anonymous && userProfile?.isVerified && (
        <span className="flex-shrink-0" aria-label="Verified student" title="Verified student">
          <CheckCircle className="h-4 w-4 text-blue-600" />
        </span>
      )}
    </span>
  );
}
