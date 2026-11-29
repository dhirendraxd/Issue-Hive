import { useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, getDocs, Timestamp } from 'firebase/firestore';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/use-auth';
import { useSuperAdminRole } from '@/hooks/use-super-admin';
import { db } from '@/integrations/firebase/config';
import { setUserSuspension, setUserVerification } from '@/integrations/firebase/admin';
import type { UserProfileDoc } from '@/hooks/use-user-profile';
import type { Issue } from '@/types/issue';
import Navbar from '@/components/Navbar';
import Seo from '@/components/Seo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { CheckCircle, Loader2, RefreshCw, Shield, ShieldCheck, Users, MessageSquare, ThumbsUp } from '@/components/icons/IconifyIcons';

interface AdminUser extends UserProfileDoc {
  id: string;
}

interface IssueEngagement {
  comments: number;
  commentLikes: number;
}

interface AdminDashboardData {
  issues: Issue[];
  users: AdminUser[];
  adminIds: string[];
  engagementByIssue: Record<string, IssueEngagement>;
}

function timestampToMillis(value: unknown): number {
  if (typeof value === 'number') return value;
  if (value instanceof Date) return value.getTime();
  if (value instanceof Timestamp) return value.toMillis();
  return 0;
}

async function loadAdminDashboard(): Promise<AdminDashboardData> {
  if (!db) throw new Error('Firebase is not configured');

  const [issueSnapshot, userSnapshot, adminSnapshot, commentSnapshot] = await Promise.all([
    getDocs(collection(db, 'issues')),
    getDocs(collection(db, 'users')),
    getDocs(collection(db, 'admins')),
    getDocs(collection(db, 'comments')),
  ]);

  const issues = issueSnapshot.docs.map((snapshot) => {
    const data = snapshot.data();
    return {
      ...data,
      id: snapshot.id,
      createdAt: timestampToMillis(data.createdAt),
      updatedAt: timestampToMillis(data.updatedAt),
      votes: typeof data.votes === 'number' ? data.votes : 0,
    } as Issue;
  });

  const users = userSnapshot.docs.map((snapshot) => ({
    id: snapshot.id,
    ...snapshot.data(),
  })) as AdminUser[];

  const engagementByIssue: Record<string, IssueEngagement> = {};
  commentSnapshot.docs.forEach((snapshot) => {
    const data = snapshot.data();
    if (typeof data.issueId !== 'string') return;
    const engagement = engagementByIssue[data.issueId] ?? { comments: 0, commentLikes: 0 };
    engagement.comments += 1;
    engagement.commentLikes += typeof data.likes === 'number' ? data.likes : 0;
    engagementByIssue[data.issueId] = engagement;
  });

  return {
    issues,
    users,
    adminIds: adminSnapshot.docs.map((snapshot) => snapshot.id),
    engagementByIssue,
  };
}

function StatCard({ title, value, icon }: { title: string; value: number; icon: React.ReactNode }) {
  return (
    <Card className="border-white/60 bg-white/80">
      <CardContent className="flex items-center justify-between p-5">
        <div>
          <p className="text-sm text-muted-foreground">{title}</p>
          <p className="mt-1 text-2xl font-semibold">{value.toLocaleString()}</p>
        </div>
        <div className="rounded-full bg-orange-100 p-3 text-orange-700">{icon}</div>
      </CardContent>
    </Card>
  );
}

function AdminLoading() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center gap-3 text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin" />
      Loading administration panel...
    </div>
  );
}

export default function SuperAdmin() {
  const { user, loading: authLoading } = useAuth();
  const {
    data: isSuperAdmin,
    isLoading: roleLoading,
    isError: roleError,
    error: roleErrorDetails,
  } = useSuperAdminRole(user?.uid);
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const dashboard = useQuery({
    queryKey: ['super-admin-dashboard'],
    queryFn: loadAdminDashboard,
    enabled: !!user && isSuperAdmin === true,
    staleTime: 30_000,
  });

  const data = dashboard.data;
  const verifiedCount = data?.users.filter((profile) => profile.isVerified && !data.adminIds.includes(profile.id)).length ?? 0;
  const suspendedCount = data?.users.filter((profile) => profile.isSuspended && !data.adminIds.includes(profile.id)).length ?? 0;
  const activeIssues = data?.issues.filter((issue) => issue.status !== 'resolved').length ?? 0;
  const totalEngagement = data
    ? data.issues.reduce((total, issue) => {
        const engagement = data.engagementByIssue[issue.id];
        return total + Math.max(0, issue.votes) + (engagement?.comments ?? 0) + (engagement?.commentLikes ?? 0);
      }, 0)
    : 0;

  const filteredUsers = useMemo(() => {
    const users = data?.users ?? [];
    const term = search.trim().toLowerCase();
    if (!term) return users;
    return users.filter((profile) =>
      [profile.displayName, profile.username, profile.college, profile.id]
        .some((value) => value?.toLowerCase().includes(term)),
    );
  }, [data?.users, search]);

  const topIssues = useMemo(() => {
    if (!data) return [];
    return [...data.issues]
      .sort((a, b) => {
        const score = (issue: Issue) => {
          const engagement = data.engagementByIssue[issue.id];
          return Math.max(0, issue.votes) + (engagement?.comments ?? 0) + (engagement?.commentLikes ?? 0);
        };
        return score(b) - score(a) || b.createdAt - a.createdAt;
      })
      .slice(0, 10);
  }, [data]);

  if (authLoading || (user && roleLoading)) return <AdminLoading />;
  if (!user) return <Navigate to="/auth" replace />;
  if (roleError) {
    return (
      <div className="min-h-screen bg-stone-50">
        <Navbar />
        <main className="mx-auto max-w-3xl px-4 pt-32">
          <Card className="border-red-200">
            <CardContent className="p-6 text-sm text-red-700">
              <p>Unable to check administrator access. Confirm the Firestore rules are deployed.</p>
              {roleErrorDetails instanceof Error && <p className="mt-2">{roleErrorDetails.message}</p>}
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }
  if (!isSuperAdmin) return <Navigate to="/dashboard" replace />;

  const updateVerification = async (profile: AdminUser) => {
    if (!user || data?.adminIds.includes(profile.id)) return;
    setUpdatingUserId(profile.id);
    try {
      await setUserVerification(profile.id, !profile.isVerified, user.uid);
      await queryClient.invalidateQueries({ queryKey: ['super-admin-dashboard'] });
      toast.success(profile.isVerified ? 'Student verification removed' : 'Student verified');
    } catch (error) {
      console.error('Unable to update student verification:', error);
      toast.error('Could not update verification. Check your admin access and try again.');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const updateSuspension = async (profile: AdminUser) => {
    if (!user || data?.adminIds.includes(profile.id)) return;
    const suspending = !profile.isSuspended;
    if (suspending && !window.confirm(`Suspend ${profile.displayName || 'this user'}? Their account and existing content will be retained.`)) {
      return;
    }
    setUpdatingUserId(profile.id);
    try {
      await setUserSuspension(profile.id, suspending, user.uid);
      await queryClient.invalidateQueries({ queryKey: ['super-admin-dashboard'] });
      toast.success(suspending ? 'User suspended' : 'User access restored');
    } catch (error) {
      console.error('Unable to update user suspension:', error);
      toast.error('Could not update user access. Check your admin access and try again.');
    } finally {
      setUpdatingUserId(null);
    }
  };

  return (
    <div className="min-h-screen bg-stone-50">
      <Seo title="College Admin" description="Read-only issue analytics and student account administration." path="/admin" noIndex />
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 pb-20 pt-32">
        <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="mb-2 flex items-center gap-2 text-orange-700">
              <Shield className="h-5 w-5" />
              <span className="text-sm font-semibold uppercase tracking-wide">College administration</span>
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Super admin panel</h1>
            <p className="mt-2 text-muted-foreground">Review issue engagement and manage student verification and access.</p>
            <p className="mt-1 text-xs text-muted-foreground">Issues are view-only here. Suspended accounts and their existing content are retained.</p>
          </div>
          <Button variant="outline" onClick={() => dashboard.refetch()} disabled={dashboard.isFetching}>
            <RefreshCw className={`mr-2 h-4 w-4 ${dashboard.isFetching ? 'animate-spin' : ''}`} />
            Refresh analytics
          </Button>
        </div>

        {dashboard.isLoading ? (
          <AdminLoading />
        ) : dashboard.isError ? (
          <Card className="border-red-200">
            <CardContent className="p-6 text-sm text-red-700">
              Could not load college analytics. Confirm Firestore rules are deployed and this account is allowlisted as an administrator.
              {dashboard.error instanceof Error && <p className="mt-2">{dashboard.error.message}</p>}
            </CardContent>
          </Card>
        ) : data ? (
          <>
            <section className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard title="Total issues" value={data.issues.length} icon={<MessageSquare className="h-5 w-5" />} />
              <StatCard title="Open issues" value={activeIssues} icon={<RefreshCw className="h-5 w-5" />} />
              <StatCard title="Student accounts" value={data.users.filter((profile) => !data.adminIds.includes(profile.id)).length} icon={<Users className="h-5 w-5" />} />
              <StatCard title="Verified students" value={verifiedCount} icon={<ShieldCheck className="h-5 w-5" />} />
            </section>

            <div className="mb-8 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(240px,1fr)]">
              <Card className="border-white/60 bg-white/90">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <ThumbsUp className="h-5 w-5 text-orange-600" />
                    Most engaged issues
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {topIssues.length ? (
                    <div className="space-y-3">
                      {topIssues.map((issue) => {
                        const engagement = data.engagementByIssue[issue.id] ?? { comments: 0, commentLikes: 0 };
                        return (
                          <div key={issue.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-medium">{issue.title}</p>
                              <p className="mt-1 text-xs text-muted-foreground">
                                {issue.category} · {issue.status.replace('_', ' ')}
                              </p>
                            </div>
                            <div className="flex items-center gap-3 text-xs text-muted-foreground">
                              <span className="inline-flex items-center gap-1" title="Net votes">
                                <ThumbsUp className="h-3 w-3" /> {issue.votes}
                              </span>
                              <span className="inline-flex items-center gap-1" title="Comments">
                                <MessageSquare className="h-3 w-3" /> {engagement.comments}
                              </span>
                              <span title="Comment likes">Likes {engagement.commentLikes}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">No issues have been submitted yet.</p>
                  )}
                </CardContent>
              </Card>

              <Card className="border-white/60 bg-white/90">
                <CardHeader><CardTitle>Community activity</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="text-muted-foreground">Engagement points</span>
                    <strong>{totalEngagement.toLocaleString()}</strong>
                  </div>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="text-muted-foreground">Resolved issues</span>
                    <strong>{data.issues.filter((issue) => issue.status === 'resolved').length.toLocaleString()}</strong>
                  </div>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="text-muted-foreground">Suspended accounts</span>
                    <strong>{suspendedCount.toLocaleString()}</strong>
                  </div>
                  <p className="border-t pt-3 text-xs leading-relaxed text-muted-foreground">
                    Engagement points combine positive net-vote scores, comments, and comment likes; they are not raw vote totals.
                  </p>
                </CardContent>
              </Card>
            </div>

            <Card className="border-white/60 bg-white/90">
              <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle>Student accounts</CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">Verify students or suspend accounts that do not belong to this college.</p>
                </div>
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search name, username, college, or ID"
                  className="sm:max-w-sm"
                  aria-label="Search student accounts"
                />
              </CardHeader>
              <CardContent>
                {filteredUsers.length ? (
                  <div className="space-y-3">
                    {filteredUsers.map((profile) => {
                      const isAdminAccount = data.adminIds.includes(profile.id);
                      const issueCount = data.issues.filter((issue) => issue.createdBy === profile.id).length;
                      const busy = updatingUserId === profile.id;
                      return (
                        <div key={profile.id} className="flex flex-col gap-4 rounded-lg border p-4 lg:flex-row lg:items-center">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-medium">{profile.displayName || profile.username || 'Unnamed account'}</p>
                              {profile.isVerified && (
                                <Badge className="gap-1 bg-blue-100 text-blue-800 hover:bg-blue-100">
                                  <CheckCircle className="h-3 w-3" /> Verified
                                </Badge>
                              )}
                              {profile.isSuspended && <Badge variant="destructive">Suspended</Badge>}
                              {isAdminAccount && <Badge variant="outline">Admin</Badge>}
                            </div>
                            <p className="mt-1 truncate text-xs text-muted-foreground">User ID: {profile.id}</p>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {profile.college || 'College not provided'} · {issueCount} {issueCount === 1 ? 'issue' : 'issues'}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              variant={profile.isVerified ? 'outline' : 'default'}
                              onClick={() => void updateVerification(profile)}
                              disabled={busy || isAdminAccount}
                            >
                              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle className="mr-2 h-4 w-4" />}
                              {profile.isVerified ? 'Remove verification' : 'Verify student'}
                            </Button>
                            <Button
                              size="sm"
                              variant={profile.isSuspended ? 'outline' : 'destructive'}
                              onClick={() => void updateSuspension(profile)}
                              disabled={busy || isAdminAccount}
                            >
                              {profile.isSuspended ? 'Restore access' : 'Suspend account'}
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="py-8 text-center text-sm text-muted-foreground">No student accounts match this search.</p>
                )}
              </CardContent>
            </Card>
          </>
        ) : null}
      </main>
    </div>
  );
}
