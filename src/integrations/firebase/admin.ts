import { deleteField, doc, Timestamp, updateDoc } from 'firebase/firestore';
import { db } from './config';

function requireDatabase() {
  if (!db) throw new Error('Firebase is not configured');
  return db;
}

export async function setUserVerification(
  userId: string,
  verified: boolean,
  adminId: string,
): Promise<void> {
  const firestore = requireDatabase();
  await updateDoc(doc(firestore, 'users', userId), {
    isVerified: verified,
    verifiedAt: verified ? Timestamp.now() : deleteField(),
    verifiedBy: verified ? adminId : deleteField(),
  });
}

export async function setUserSuspension(
  userId: string,
  suspended: boolean,
  adminId: string,
): Promise<void> {
  const firestore = requireDatabase();
  await updateDoc(doc(firestore, 'users', userId), {
    isSuspended: suspended,
    suspendedAt: suspended ? Timestamp.now() : deleteField(),
    suspendedBy: suspended ? adminId : deleteField(),
    suspensionReason: suspended ? 'Suspended by college administration' : deleteField(),
  });
}
