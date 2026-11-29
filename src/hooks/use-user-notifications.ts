import { useEffect } from 'react';
import {
  collection,
  doc,
  DocumentData,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  QuerySnapshot,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { db } from '@/integrations/firebase/config';

export interface UserNotification {
  id: string;
  type: 'student_verified';
  title: string;
  message: string;
  createdAt: number;
  read: boolean;
}

function mapNotifications(snapshot: QuerySnapshot<DocumentData>): UserNotification[] {
  return snapshot.docs.map((document) => {
    const data = document.data();
    const createdAt = data.createdAt;

    return {
      id: document.id,
      type: data.type as UserNotification['type'],
      title: typeof data.title === 'string' ? data.title : 'Account update',
      message: typeof data.message === 'string' ? data.message : '',
      createdAt: createdAt instanceof Timestamp
        ? createdAt.toMillis()
        : typeof createdAt === 'number' ? createdAt : 0,
      read: data.read === true,
    };
  });
}

export function useUserNotifications(userId?: string) {
  const queryClient = useQueryClient();
  const queryKey = ['user-notifications', userId] as const;

  const result = useQuery({
    queryKey,
    enabled: !!userId && !!db,
    queryFn: async () => {
      if (!userId || !db) return [];
      const notificationsQuery = query(
        collection(db, 'users', userId, 'notifications'),
        orderBy('createdAt', 'desc'),
      );
      const snapshot = await getDocs(notificationsQuery);
      return mapNotifications(snapshot);
    },
  });

  useEffect(() => {
    if (!userId || !db) return;
    const notificationsQuery = query(
      collection(db, 'users', userId, 'notifications'),
      orderBy('createdAt', 'desc'),
    );

    return onSnapshot(
      notificationsQuery,
      (snapshot) => queryClient.setQueryData(['user-notifications', userId], mapNotifications(snapshot)),
      (error) => console.error('Unable to subscribe to user notifications:', error),
    );
  }, [queryClient, userId]);

  return result;
}

export async function markUserNotificationsRead(userId: string, notificationIds: string[]) {
  if (!db) throw new Error('Firebase is not configured');
  if (notificationIds.length === 0) return;

  const batch = writeBatch(db);
  notificationIds.forEach((notificationId) => {
    batch.update(doc(db, 'users', userId, 'notifications', notificationId), { read: true });
  });
  await batch.commit();
}
