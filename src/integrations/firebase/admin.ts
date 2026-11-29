import { collection, deleteField, doc, Timestamp, updateDoc, writeBatch } from 'firebase/firestore';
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
  const userRef = doc(firestore, 'users', userId);
  if (!verified) {
    await updateDoc(userRef, {
      isVerified: false,
      verifiedAt: deleteField(),
      verifiedBy: deleteField(),
    });
    return;
  }

  const batch = writeBatch(firestore);
  batch.update(userRef, {
    isVerified: true,
    verifiedAt: Timestamp.now(),
    verifiedBy: adminId,
  });
  batch.set(doc(collection(userRef, 'notifications')), {
    type: 'student_verified',
    title: 'Student account verified',
    message: 'Your student account has been verified by college administration.',
    createdAt: Timestamp.now(),
    read: false,
    createdBy: adminId,
  });
  await batch.commit();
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
