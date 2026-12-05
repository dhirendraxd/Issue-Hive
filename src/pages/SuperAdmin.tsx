import { useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, getDocs, Timestamp } from 'firebase/firestore';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from 'recharts';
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
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { CheckCircle, Loader2, RefreshCw, ShieldCheck, Users, MessageSquare, ThumbsUp, TrendingUp } from '@/components/icons/IconifyIcons';
import ParticlesBackground from '@/components/ParticlesBackground';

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

type StudentFilter = 'all' | 'verified' | 'unverified' | 'suspended';
type AdminUserAction = 'verify' | 'remove-verification' | 'suspend' | 'restore-access';

const issueStatusConfig = {
  received: { label: 'Received', color: '#f97316' },
  in_progress: { label: 'In progress', color: '#3b82f6' },
  resolved: { label: 'Resolved', color: '#22c55e' },
} satisfies ChartConfig;

const issueTrendConfig = {
  issues: { label: 'Issues submitted', color: '#f97316' },
} satisfies ChartConfig;

const categoryConfig = {
  issues: { label: 'Issues', color: '#6366f1' },
} satisfies ChartConfig;

const verificationConfig = {
  verified: { label: 'Verified', color: '#2563eb' },
  unverified: { label: 'Not verified', color: '#d6d3d1' },
} satisfies ChartConfig;

function timestampToMillis(value: unknown): number {
  if (typeof value === 'number') return value;
  if (value instanceof Date) return value.getTime();
  if (value instanceof Timestamp) return value.toMillis();
  return 0;
}

function getDailyIssueSubmissions(issues: Issue[]) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dailyCounts = new Map<number, number>();

  for (let offset = 13; offset >= 0; offset -= 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - offset);
    dailyCounts.set(date.getTime(), 0);
  }

  issues.forEach((issue) => {
    const createdAt = new Date(issue.createdAt);
    createdAt.setHours(0, 0, 0, 0);
    const dateKey = createdAt.getTime();
    if (dailyCounts.has(dateKey)) {
      dailyCounts.set(dateKey, (dailyCounts.get(dateKey) ?? 0) + 1);
    }
  });

  return [...dailyCounts].map(([timestamp, count]) => ({
    day: new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    issues: count,
  }));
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
    <Card className="rounded-2xl border-white/60 bg-white/70 shadow-lg shadow-orange-100/20 backdrop-blur-xl">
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
  const [studentFilter, setStudentFilter] = useState<StudentFilter>('all');
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [pendingUserAction, setPendingUserAction] = useState<{
    profile: AdminUser;
    action: AdminUserAction;
  } | null>(null);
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
  const studentUsers = useMemo(
    () => (data?.users ?? []).filter((profile) => !data?.adminIds.includes(profile.id)),
    [data?.users, data?.adminIds],
  );
  const verifiedStudents = studentUsers.filter((profile) => profile.isVerified).length;
  const unverifiedStudents = studentUsers.length - verifiedStudents;
  const resolvedIssues = data?.issues.filter((issue) => issue.status === 'resolved').length ?? 0;
  const issueStatusData = [
    { status: 'received', count: data?.issues.filter((issue) => issue.status === 'received').length ?? 0 },
    { status: 'in_progress', count: data?.issues.filter((issue) => issue.status === 'in_progress').length ?? 0 },
    { status: 'resolved', count: resolvedIssues },
  ];
  const categoryData = data
    ? [...new Set(data.issues.map((issue) => issue.category || 'Other'))]
        .map((category) => ({
          category,
          issues: data.issues.filter((issue) => (issue.category || 'Other') === category).length,
        }))
        .sort((a, b) => b.issues - a.issues)
    : [];
  const verificationData = [
    { status: 'verified', count: verifiedStudents, fill: verificationConfig.verified.color },
    { status: 'unverified', count: unverifiedStudents, fill: verificationConfig.unverified.color },
  ];
  const issueTrend = useMemo(() => getDailyIssueSubmissions(data?.issues ?? []), [data?.issues]);

  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return studentUsers.filter((profile) => {
      const matchesSearch = !term || [profile.displayName, profile.username, profile.college, profile.id]
        .some((value) => value?.toLowerCase().includes(term));
      const matchesFilter = studentFilter === 'all'
        || (studentFilter === 'verified' && profile.isVerified === true)
        || (studentFilter === 'unverified' && !profile.isVerified)
        || (studentFilter === 'suspended' && profile.isSuspended === true);
      return matchesSearch && matchesFilter;
    });
  }, [studentUsers, search, studentFilter]);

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

  const confirmUserAction = async () => {
    if (!pendingUserAction) return;
    if (pendingUserAction.action === 'verify' || pendingUserAction.action === 'remove-verification') {
      await updateVerification(pendingUserAction.profile);
    } else {
      await updateSuspension(pendingUserAction.profile);
    }
    setPendingUserAction(null);
  };

  const actionLabels: Record<AdminUserAction, string> = {
    verify: 'Verify student',
    'remove-verification': 'Remove verification',
    suspend: 'Suspend account',
    'restore-access': 'Restore access',
  };

  return (
    <div className="min-h-screen bg-stone-50">
      <Seo title="College Admin" description="Read-only issue analytics and student account administration." path="/admin" noIndex />
      <ParticlesBackground fullPage hexOpacity={0.10}>
        <Navbar />
        <main className="mx-auto max-w-7xl px-4 pb-20 pt-32">
          <div className="mb-4 flex justify-end">
            <Button variant="outline" className="rounded-full bg-white/80" onClick={() => dashboard.refetch()} disabled={dashboard.isFetching}>
              <RefreshCw className={`mr-2 h-4 w-4 ${dashboard.isFetching ? 'animate-spin' : ''}`} />
              Refresh analytics
            </Button>
          </div>

          <nav aria-label="Admin dashboard sections" className="mb-8 flex flex-wrap gap-2 rounded-2xl border border-white/60 bg-white/50 p-2 shadow-lg shadow-orange-100/20 backdrop-blur-xl">
            <a href="#admin-overview" className="rounded-full px-4 py-2 text-sm font-medium text-stone-700 transition-colors hover:bg-white hover:text-orange-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500">Overview</a>
            <a href="#admin-analytics" className="rounded-full px-4 py-2 text-sm font-medium text-stone-700 transition-colors hover:bg-white hover:text-orange-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500">Issue analytics</a>
            <a href="#admin-students" className="rounded-full px-4 py-2 text-sm font-medium text-stone-700 transition-colors hover:bg-white hover:text-orange-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500">Students</a>
          </nav>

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
            <section id="admin-overview" className="mb-8 scroll-mt-28 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard title="Total issues" value={data.issues.length} icon={<MessageSquare className="h-5 w-5" />} />
              <StatCard title="Open issues" value={activeIssues} icon={<RefreshCw className="h-5 w-5" />} />
              <StatCard title="Student accounts" value={studentUsers.length} icon={<Users className="h-5 w-5" />} />
              <StatCard title="Verified students" value={verifiedCount} icon={<ShieldCheck className="h-5 w-5" />} />
            </section>

            <section id="admin-analytics" className="mb-8 scroll-mt-28 grid gap-6 lg:grid-cols-2" aria-label="Project status reports">
              <Card className="rounded-2xl border-white/60 bg-white/70 shadow-lg shadow-orange-100/20 backdrop-blur-xl">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <TrendingUp className="h-5 w-5 text-orange-600" />
                    Issue status report
                  </CardTitle>
                  <p className="text-sm text-muted-foreground">
                    {resolvedIssues} of {data.issues.length} issues resolved
                    {data.issues.length > 0 && ` · ${Math.round((resolvedIssues / data.issues.length) * 100)}% resolution rate`}
                  </p>
                </CardHeader>
                <CardContent>
                  <ChartContainer config={issueStatusConfig} className="h-[260px] w-full aspect-auto">
                    <BarChart data={issueStatusData} accessibilityLayer>
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="status" tickLine={false} axisLine={false} tickFormatter={(value: string) => issueStatusConfig[value as keyof typeof issueStatusConfig]?.label ?? value} />
                      <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
                      <ChartTooltip cursor={false} content={<ChartTooltipContent labelFormatter={(value) => issueStatusConfig[value as keyof typeof issueStatusConfig]?.label ?? value} />} />
                      <Bar dataKey="count" name="Issues" radius={[6, 6, 0, 0]}>
                        {issueStatusData.map((entry) => (
                          <Cell key={entry.status} fill={issueStatusConfig[entry.status as keyof typeof issueStatusConfig].color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ChartContainer>
                </CardContent>
              </Card>

              <Card className="rounded-2xl border-white/60 bg-white/70 shadow-lg shadow-orange-100/20 backdrop-blur-xl">
                <CardHeader>
                  <CardTitle>Submissions · last 14 days</CardTitle>
                  <p className="text-sm text-muted-foreground">Daily issue reports across the college community.</p>
                </CardHeader>
                <CardContent>
                  <ChartContainer config={issueTrendConfig} className="h-[260px] w-full aspect-auto">
                    <AreaChart data={issueTrend} accessibilityLayer>
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="day" tickLine={false} axisLine={false} minTickGap={24} />
                      <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
                      <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
                      <Area dataKey="issues" type="monotone" stroke="#f97316" fill="#fed7aa" fillOpacity={0.65} />
                    </AreaChart>
                  </ChartContainer>
                </CardContent>
              </Card>

              <Card className="rounded-2xl border-white/60 bg-white/70 shadow-lg shadow-orange-100/20 backdrop-blur-xl">
                <CardHeader>
                  <CardTitle>Issues by category</CardTitle>
                  <p className="text-sm text-muted-foreground">See which areas generate the most reports.</p>
                </CardHeader>
                <CardContent>
                  {categoryData.length ? (
                    <ChartContainer config={categoryConfig} className="h-[260px] w-full aspect-auto">
                      <BarChart data={categoryData} layout="vertical" accessibilityLayer margin={{ left: 8, right: 12 }}>
                        <CartesianGrid horizontal={false} />
                        <XAxis type="number" allowDecimals={false} hide />
                        <YAxis dataKey="category" type="category" tickLine={false} axisLine={false} width={110} />
                        <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
                        <Bar dataKey="issues" name="Issues" fill="#6366f1" radius={[0, 6, 6, 0]} />
                      </BarChart>
                    </ChartContainer>
                  ) : (
                    <p className="flex h-[260px] items-center justify-center text-sm text-muted-foreground">No issue data to chart yet.</p>
                  )}
                </CardContent>
              </Card>

              <Card className="rounded-2xl border-white/60 bg-white/70 shadow-lg shadow-orange-100/20 backdrop-blur-xl">
                <CardHeader>
                  <CardTitle>Student verification</CardTitle>
                  <p className="text-sm text-muted-foreground">Verification coverage across student accounts.</p>
                </CardHeader>
                <CardContent className="grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(150px,1fr)]">
                  <ChartContainer config={verificationConfig} className="mx-auto h-[220px] w-full max-w-[260px] aspect-auto">
                    <PieChart>
                      <ChartTooltip content={<ChartTooltipContent nameKey="status" />} />
                      <Pie data={verificationData} dataKey="count" nameKey="status" innerRadius={58} outerRadius={88} paddingAngle={3}>
                        {verificationData.map((entry) => (
                          <Cell key={entry.status} fill={entry.fill} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ChartContainer>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 text-sm"><span className="h-2.5 w-2.5 rounded-full bg-blue-600" /> Verified</span>
                      <strong>{verifiedStudents.toLocaleString()}</strong>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 text-sm"><span className="h-2.5 w-2.5 rounded-full bg-stone-300" /> Not verified</span>
                      <strong>{unverifiedStudents.toLocaleString()}</strong>
                    </div>
                    <p className="border-t pt-3 text-sm text-muted-foreground">
                      {studentUsers.length
                        ? `${Math.round((verifiedStudents / studentUsers.length) * 100)}% of student accounts verified`
                        : 'No student accounts available yet.'}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </section>

            <div className="mb-8 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(240px,1fr)]">
              <Card className="rounded-2xl border-white/60 bg-white/70 shadow-lg shadow-orange-100/20 backdrop-blur-xl">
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

              <Card className="rounded-2xl border-white/60 bg-white/70 shadow-lg shadow-orange-100/20 backdrop-blur-xl">
                <CardHeader><CardTitle>Community activity</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="text-muted-foreground">Engagement points</span>
                    <strong>{totalEngagement.toLocaleString()}</strong>
                  </div>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="text-muted-foreground">Resolved issues</span>
                    <strong>{resolvedIssues.toLocaleString()}</strong>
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

            <Card id="admin-students" className="scroll-mt-28 rounded-2xl border-white/60 bg-white/70 shadow-lg shadow-orange-100/20 backdrop-blur-xl">
              <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle>Student accounts</CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">Open profiles, verify students, or suspend accounts that do not belong to this college.</p>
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
                <div className="mb-4 flex flex-wrap gap-2" aria-label="Filter student accounts">
                  {([
                    ['all', `All (${studentUsers.length})`],
                    ['verified', `Verified (${verifiedStudents})`],
                    ['unverified', `Not verified (${unverifiedStudents})`],
                    ['suspended', `Suspended (${suspendedCount})`],
                  ] as const).map(([filter, label]) => (
                    <Button
                      key={filter}
                      size="sm"
                      variant={studentFilter === filter ? 'default' : 'outline'}
                      onClick={() => setStudentFilter(filter)}
                      aria-pressed={studentFilter === filter}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
                {filteredUsers.length ? (
                  <div className="space-y-3">
                    {filteredUsers.map((profile) => {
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
                              {!profile.isVerified && <Badge variant="outline">Not verified</Badge>}
                              {profile.isSuspended && <Badge variant="destructive">Suspended</Badge>}
                            </div>
                            <p className="mt-1 truncate text-xs text-muted-foreground">User ID: {profile.id}</p>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {profile.college || 'College not provided'} · {issueCount} {issueCount === 1 ? 'issue' : 'issues'}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Button size="sm" variant="outline" asChild>
                              <Link to={`/u/${profile.id}`}>View profile</Link>
                            </Button>
                            <Button
                              size="sm"
                              variant={profile.isVerified ? 'outline' : 'default'}
                              onClick={() => setPendingUserAction({
                                profile,
                                action: profile.isVerified ? 'remove-verification' : 'verify',
                              })}
                              disabled={busy}
                            >
                              <CheckCircle className="mr-2 h-4 w-4" />
                              {profile.isVerified ? 'Remove verification' : 'Verify student'}
                            </Button>
                            <Button
                              size="sm"
                              variant={profile.isSuspended ? 'outline' : 'destructive'}
                              onClick={() => setPendingUserAction({
                                profile,
                                action: profile.isSuspended ? 'restore-access' : 'suspend',
                              })}
                              disabled={busy}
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
        <Dialog
          open={pendingUserAction !== null}
          onOpenChange={(open) => {
            if (!open && !updatingUserId) setPendingUserAction(null);
          }}
        >
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
            {pendingUserAction && (() => {
              const { profile, action } = pendingUserAction;
              const userIssues = data?.issues.filter((issue) => issue.createdBy === profile.id) ?? [];
              const joinedAt = profile.createdAt
                ? new Date(typeof profile.createdAt === 'string' ? profile.createdAt : timestampToMillis(profile.createdAt))
                    .toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
                : 'Not provided';
              const isSuspending = action === 'suspend';
              const isUpdating = updatingUserId === profile.id;

              return (
                <>
                  <DialogHeader>
                    <DialogTitle>Review student details</DialogTitle>
                    <DialogDescription>
                      Review this account before you {action === 'verify' ? 'verify the student' : action === 'remove-verification' ? 'remove verification' : action === 'suspend' ? 'suspend the account' : 'restore account access'}.
                    </DialogDescription>
                  </DialogHeader>

                  <div className="space-y-5">
                    <div className="rounded-xl border bg-stone-50/80 p-4">
                      <p className="text-lg font-semibold">{profile.displayName || profile.username || 'Unnamed account'}</p>
                      <p className="mt-1 break-all text-sm text-muted-foreground">{profile.email || 'Email not provided'}</p>
                      <p className="mt-1 text-xs text-muted-foreground">User ID: {profile.id}</p>
                    </div>

                    <dl className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <dt className="text-xs font-medium text-muted-foreground">Username</dt>
                        <dd className="mt-1 text-sm">{profile.username ? `@${profile.username}` : 'Not provided'}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-muted-foreground">College</dt>
                        <dd className="mt-1 text-sm">{profile.college || 'Not provided'}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-muted-foreground">Location</dt>
                        <dd className="mt-1 text-sm">{profile.location || 'Not provided'}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-muted-foreground">Account created</dt>
                        <dd className="mt-1 text-sm">{joinedAt}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-muted-foreground">Issues submitted</dt>
                        <dd className="mt-1 text-sm">{userIssues.length}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-muted-foreground">Resolved issues</dt>
                        <dd className="mt-1 text-sm">{userIssues.filter((issue) => issue.status === 'resolved').length}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-muted-foreground">Student verification</dt>
                        <dd className="mt-1 text-sm">{profile.isVerified ? 'Verified' : 'Not verified'}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-muted-foreground">Account access</dt>
                        <dd className="mt-1 text-sm">{profile.isSuspended ? 'Suspended' : 'Active'}</dd>
                      </div>
                    </dl>

                    {profile.bio && (
                      <div>
                        <p className="text-xs font-medium text-muted-foreground">About</p>
                        <p className="mt-1 whitespace-pre-wrap text-sm">{profile.bio}</p>
                      </div>
                    )}
                    <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                      {isSuspending
                        ? 'Suspending blocks this account from using IssueHive. Existing issues and other content will be retained.'
                        : action === 'verify'
                          ? 'Verification adds a verified student badge to this account.'
                          : action === 'remove-verification'
                            ? 'Removing verification takes away the verified student badge.'
                            : 'Restoring access allows this account to use IssueHive again.'}
                    </p>
                  </div>

                  <DialogFooter className="gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setPendingUserAction(null)}
                      disabled={isUpdating}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant={isSuspending ? 'destructive' : 'default'}
                      onClick={() => void confirmUserAction()}
                      disabled={isUpdating}
                    >
                      {isUpdating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      {isUpdating ? 'Updating...' : actionLabels[action]}
                    </Button>
                  </DialogFooter>
                </>
              );
            })()}
          </DialogContent>
        </Dialog>
      </ParticlesBackground>
    </div>
  );
}
