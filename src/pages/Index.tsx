import { useEffect, useMemo, useState, lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { collection, getCountFromServer } from "firebase/firestore";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { motion, useReducedMotion } from "framer-motion";
import Navbar from "@/components/Navbar";
import Seo from "@/components/Seo";
import { useIssuesFirebase } from "@/hooks/use-issues-firebase";
import { useAuth } from "@/hooks/use-auth";
import { db, isFirebaseConfigured } from "@/integrations/firebase/config";
import { ArrowRight, MessageSquare, ThumbsUp } from "@/components/icons/IconifyIcons";
import { SEO } from "@/lib/seo";
import CommunityCTA from "@/components/CommunityCTA";
import SiteFooter from "@/components/SiteFooter";
import { useIsMobile } from "@/hooks/use-mobile";
import { useIssueEngagement } from "@/hooks/use-issue-engagement";
import type { Issue } from "@/types/issue";
import UserAvatar from "@/components/UserAvatar";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

// Lazy load heavy particle/animation components (framer-motion already code-split via vite.config)
// Only load on desktop for better mobile performance
const HeroRings = lazy(() => import("@/components/HeroRings"));
const AmbientDust = lazy(() => import("@/components/AmbientDust"));
const BubbleParticles = lazy(() => import("@/components/BubbleParticles"));
const ParticlesBackground = lazy(() => import("@/components/ParticlesBackground"));
const IssueDetailDialog = lazy(() => import("@/components/IssueDetailDialog"));

const HERO_TAGLINES = [
  "Campus voices in Nepal: report campus problems, share campus event posts, and grow community engagement.",
  "Report campus problems, share campus events, and help your community move forward.",
  "Make campus concerns visible and support solutions together.",
  "Share campus issues and help build a more responsive community.",
];

function Hero() {
  const { user } = useAuth();
  const [typedTagline, setTypedTagline] = useState("");

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTypedTagline(HERO_TAGLINES[0]);
      return;
    }

    let messageIndex = 0;
    let characterIndex = 0;
    let deleting = false;
    let timeout: number;

    const animate = () => {
      const message = Array.from(HERO_TAGLINES[messageIndex]);
      characterIndex += deleting ? -1 : 1;
      setTypedTagline(message.slice(0, characterIndex).join(""));

      if (!deleting && characterIndex === message.length) {
        deleting = true;
        timeout = window.setTimeout(animate, 2200);
        return;
      }

      if (deleting && characterIndex === 0) {
        deleting = false;
        messageIndex = (messageIndex + 1) % HERO_TAGLINES.length;
      }

      timeout = window.setTimeout(animate, deleting ? 24 : 48);
    };

    timeout = window.setTimeout(animate, 500);
    return () => window.clearTimeout(timeout);
  }, []);
  
  return (
    <section className="relative overflow-hidden min-h-[100svh] flex items-center">
      <div className="relative z-10 mx-auto max-w-6xl px-6 md:px-8 py-20 md:py-28">
        {/* Content wrapper */}
        <motion.div 
          className="flex flex-col items-center text-center gap-4 md:gap-6 relative"
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
        >
          <h1 className="text-4xl md:text-6xl font-display font-semibold tracking-tight leading-tight">
            Student Voice Platform for
            <br />
            Campus Issue Reporting
          </h1>
          <p className="flex h-16 max-w-2xl items-center justify-center text-xs leading-5 text-muted-foreground/90 md:text-sm md:leading-6">
            <span aria-hidden="true">{typedTagline}</span>
            <span className="ml-0.5 inline-block h-4 border-l border-orange-500 align-middle motion-safe:animate-pulse" aria-hidden="true" />
          </p>
          <span className="sr-only">{HERO_TAGLINES[0]}</span>

          <div className="mt-2 md:mt-4 flex gap-3">
            <Button
              asChild
              size="lg"
              className="group rounded-full h-12 px-7 bg-black text-white hover:bg-orange-400/90 tracking-wide transition-colors uppercase font-display font-medium text-[13px]"
            >
              <Link
                to={user ? "/raise-issue" : "/auth"}
                aria-label={user ? "Report a campus issue" : "Join IssueHive"}
              >
                Get Started <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

function StatCards({ total, open, users }: { total: number; open: number; users?: number }) {
  const items = [
    { label: "Total Issues", value: total },
    { label: "Open Issues", value: open },
    { label: "Registered Users", value: users },
  ];

  // Count animation: quickly 1 -> 100, then settle to actual value (up or down)
  function CountUpNumber({ value, upDuration = 700, settleDuration = 500 }: { value?: number; upDuration?: number; settleDuration?: number }) {
    const [display, setDisplay] = useState(0);

    useEffect(() => {
      if (value === undefined) return;

      let raf: number;
      const maxPhase = 100;

      // Phase 1: 1 -> 100 fast
      const start1 = performance.now();
      const step1 = (now: number) => {
        const t = Math.min(1, (now - start1) / upDuration);
        const eased = 1 - Math.pow(1 - t, 3); // ease-out
        const current = Math.max(1, Math.round(eased * maxPhase));
        setDisplay(current);
        if (t < 1) {
          raf = requestAnimationFrame(step1);
        } else {
          // Phase 2: 100 -> value
          const start2 = performance.now();
          const from = maxPhase;
          const to = value;
          const delta = to - from;
          const step2 = (now2: number) => {
            const t2 = Math.min(1, (now2 - start2) / settleDuration);
            const eased2 = 1 - Math.pow(1 - t2, 3);
            const current2 = Math.round(from + delta * eased2);
            setDisplay(current2);
            if (t2 < 1) {
              raf = requestAnimationFrame(step2);
            }
          };
          raf = requestAnimationFrame(step2);
        }
      };
      raf = requestAnimationFrame(step1);
      return () => cancelAnimationFrame(raf);
    }, [value, upDuration, settleDuration]);

    return <span className="inline-block">{display.toLocaleString()}</span>;
  }
  return (
    <div className="mx-auto max-w-6xl px-4 grid grid-cols-1 sm:grid-cols-3 gap-6">
      {items.map((i, idx) => (
        <motion.div
          key={i.label}
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-50px" }}
          transition={{ duration: 0.5, delay: idx * 0.1 }}
        >
          <Card className="rounded-2xl glass-card hover:shadow-lg hover:shadow-orange-400/20 hover:border-orange-200/40 transition-all duration-300">
            <CardContent className="py-8 text-center">
              <div className="text-3xl md:text-4xl font-display font-semibold text-orange-500">
                {i.value === undefined ? "—" : <CountUpNumber value={i.value} />}
              </div>
              <div className="mt-2 text-sm text-muted-foreground">{i.label}</div>
            </CardContent>
          </Card>
        </motion.div>
      ))}
    </div>
  );
}

const Index = () => {
  const { stats, data: allIssues } = useIssuesFirebase();
  const [featuredIssue, setFeaturedIssue] = useState<Issue | null>(null);
  const publicIssues = useMemo(
    () => (allIssues ?? []).filter((issue) => !issue.visibility || issue.visibility === "public"),
    [allIssues],
  );
  const publicIssueIds = useMemo(() => publicIssues.map((issue) => issue.id), [publicIssues]);
  const { data: issueEngagement } = useIssueEngagement(publicIssueIds);
  const featuredIssues = useMemo(
    () => [...publicIssues]
      .sort((a, b) => {
        const score = (issue: Issue) => {
          const metrics = issueEngagement?.[issue.id];
          return Math.max(0, issue.votes)
            + (metrics?.comments ?? 0)
            + (metrics?.commentLikes ?? 0);
        };
        return score(b) - score(a) || b.createdAt - a.createdAt;
      })
      .slice(0, 3),
    [publicIssues, issueEngagement],
  );
  const { data: registeredUsers } = useQuery({
    queryKey: ["registered-user-count"],
    queryFn: async () => {
      if (!db) {
        throw new Error("Firebase is not configured; registered users cannot be counted.");
      }

      try {
        const snapshot = await getCountFromServer(collection(db, "users"));
        return snapshot.data().count;
      } catch (error) {
        console.error("Failed to load registered user count:", error);
        throw error;
      }
    },
    enabled: isFirebaseConfigured && !!db,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
  const isMobile = useIsMobile();
  const prefersReducedMotion = useReducedMotion();

  const pageSections = (
    <div className="relative isolate">
      {!isMobile && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
        >
          <motion.div
            className="absolute inset-0"
            initial={{ rotate: 0 }}
            animate={{ rotate: prefersReducedMotion ? 0 : 360 }}
            transition={{ duration: 80, repeat: Infinity, ease: "linear" }}
          >
            <div className="absolute left-[14%] top-[18%] h-64 w-64 rounded-full bg-orange-300/15 blur-3xl" />
            <div className="absolute bottom-[18%] right-[14%] h-72 w-72 rounded-full bg-amber-300/10 blur-3xl" />
          </motion.div>
        </div>
      )}
      <div className="relative z-10">
      <div className="relative min-h-[100svh]">
        {!isMobile && (
          <div
            className="pointer-events-none absolute inset-0 z-0"
            style={{
              WebkitMaskImage: "linear-gradient(to bottom, black 0%, black 70%, transparent 100%)",
              maskImage: "linear-gradient(to bottom, black 0%, black 70%, transparent 100%)",
            }}
          >
            <Suspense fallback={null}>
              <HeroRings />
              <AmbientDust className="absolute inset-0 z-0 pointer-events-none" />
              <BubbleParticles className="absolute inset-0 z-0 pointer-events-none" />
            </Suspense>
          </div>
        )}
        <Hero />
      </div>

      <div className={`py-8 ${isMobile ? "bg-stone-50" : ""}`}>
        <StatCards total={stats.total} open={stats.open} users={registeredUsers} />
      </div>

      {featuredIssues.length > 0 && (
        <section aria-labelledby="featured-issues-heading" className={`px-4 pt-8 pb-14 ${isMobile ? "bg-stone-50" : ""}`}>
          <div className="mx-auto max-w-6xl">
            <div className="mb-8">
              <h2 id="featured-issues-heading" className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Most engaged issues
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">Top three by votes and discussion.</p>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {featuredIssues.map((issue) => {
                const metrics = issueEngagement?.[issue.id];
                const score = Math.max(0, issue.votes)
                  + (metrics?.comments ?? 0)
                  + (metrics?.commentLikes ?? 0);
                const authorName = issue.anonymous ? "Anonymous" : issue.createdByName || "Student";
                return (
                  <Card key={issue.id} className="group rounded-2xl border-white/60 bg-white/75 shadow-md shadow-orange-100/15 backdrop-blur-xl transition-all hover:-translate-y-0.5 hover:border-orange-200/70 hover:shadow-lg hover:shadow-orange-200/25">
                    <CardContent className="p-0">
                      <button
                        type="button"
                        className="w-full rounded-2xl p-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-inset"
                        onClick={() => setFeaturedIssue(issue)}
                        aria-label={`View issue: ${issue.title}`}
                      >
                        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                          <span>{issue.category}</span>
                          <span className="capitalize">{issue.status.replace("_", " ")}</span>
                        </div>
                        <h3 className="mt-3 line-clamp-2 min-h-12 text-lg font-semibold leading-snug transition-colors group-hover:text-orange-700">
                          {issue.title}
                        </h3>
                        <p className="mt-2 line-clamp-2 min-h-10 text-sm leading-relaxed text-muted-foreground">
                          {issue.description}
                        </p>
                        <div className="mt-4 flex items-center justify-between gap-3 border-t border-stone-200/70 pt-4">
                          <div className="flex min-w-0 items-center gap-2">
                            {issue.anonymous ? (
                              <Avatar className="h-8 w-8">
                                <AvatarFallback className="bg-stone-100 text-xs text-stone-500">A</AvatarFallback>
                              </Avatar>
                            ) : (
                              <UserAvatar
                                photoURL={issue.createdByPhotoURL}
                                userId={issue.createdBy}
                                displayName={authorName}
                                className="h-8 w-8"
                              />
                            )}
                            <span className="truncate text-xs font-medium text-stone-700">{authorName}</span>
                          </div>
                          <div className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1" title="Net votes">
                              <ThumbsUp className="h-3.5 w-3.5 text-orange-600" />
                              {Math.max(0, issue.votes)}
                            </span>
                            <span className="inline-flex items-center gap-1" title="Comments">
                              <MessageSquare className="h-3.5 w-3.5 text-blue-600" />
                              {metrics?.comments ?? 0}
                            </span>
                            <span className="font-medium text-stone-500">{score}</span>
                          </div>
                        </div>
                      </button>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <section id="submit" className={`px-4 py-20 ${isMobile ? "bg-stone-50" : ""}`}>
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="text-3xl md:text-4xl font-semibold tracking-tight">Your Voice, Your Campus</h2>
          <p className="mt-2 text-muted-foreground">
            IssueHive is a college issue reporting system for Nepal built around student voice, campus voices, and community engagement.
          </p>
          <div className="mt-6 flex justify-center">
            <Button
              asChild
              className="rounded-full h-12 px-7 bg-black text-white hover:bg-orange-400/90 tracking-wide transition-colors uppercase font-medium text-[13px]"
            >
              <Link to="/about" aria-label="Learn how IssueHive works">
                How It Works
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      <CommunityCTA />
      {featuredIssue && (
        <Suspense fallback={null}>
          <IssueDetailDialog
            issue={featuredIssue}
            open
            onOpenChange={(open) => {
              if (!open) setFeaturedIssue(null);
            }}
          />
        </Suspense>
      )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-stone-50 relative animate-in fade-in duration-300">
      <Seo
        title="Campus Issue Reporting in Nepal"
        description="IssueHive helps Nepalese campus communities report problems, share context, gather student support, and track progress from report to resolution."
        path="/"
        keywords={[
          "issue reporting nepal",
          "college issue reporting system nepal",
          "report campus problems in Nepal",
          "student voice platform",
          "campus issue tracking",
          "campus issue resolution",
          "college community engagement",
          "student-led campus improvement",
        ]}
        jsonLd={{
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          "@id": `${SEO.baseUrl}/#application`,
          name: "IssueHive",
          url: `${SEO.baseUrl}/`,
          applicationCategory: "SocialNetworkingApplication",
          operatingSystem: "Web browser",
          description:
            "A student voice platform for Nepalese campuses to report campus problems, gather community support, and track progress and resolutions.",
          inLanguage: "en-NP",
          creator: { "@id": `${SEO.baseUrl}/#creator` },
          areaServed: {
            "@type": "Country",
            name: "Nepal",
          },
          featureList: [
            "Structured campus issue reports with category and urgency",
            "Public, private, and draft issue visibility",
            "Optional anonymous display when submitting an issue",
            "Community upvotes, downvotes, and threaded comments",
            "Progress updates and issue status history",
            "Resolution notes and issue tracking",
            "Community reporting and moderation workflows",
            "User profiles, notifications, and direct messaging",
          ],
          award: "Third place at KIST Hackfest",
          educationalUse: "Semester project",
        }}
      />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 bg-black text-white rounded px-3 py-2">Skip to content</a>
  <Navbar />

  <main id="main" className="scroll-mt-20">
    {isMobile ? (
      pageSections
    ) : (
      <ParticlesBackground longFade hexOpacity={0.16}>
        {pageSections}
      </ParticlesBackground>
    )}
  </main>

      {/* Footer */}
      <SiteFooter />
    </div>
  );
};

export default Index;
