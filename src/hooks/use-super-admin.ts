import { useQuery } from '@tanstack/react-query';
import { doc, getDoc } from 'firebase/firestore';
import { db, isFirebaseConfigured } from '@/integrations/firebase/config';

export function useSuperAdminRole(userId?: string, enabled = true) {
  return useQuery({
    queryKey: ['super-admin', userId],
    enabled: !!userId && enabled && isFirebaseConfigured && !!db,
    queryFn: async () => {
      if (!userId || !db) return false;
      const adminDoc = await getDoc(doc(db, 'admins', userId));
      return adminDoc.exists();
    },
    staleTime: 60_000,
  });
}
