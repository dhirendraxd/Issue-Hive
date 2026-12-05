import { Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/use-auth";
import { useSuperAdminRole } from "@/hooks/use-super-admin";

export default function Dashboard() {
  const { user, loading } = useAuth();
  const { data: isSuperAdmin, isLoading: roleLoading } = useSuperAdminRole(user?.uid);

  if (loading || (user && roleLoading)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50">
        <div className="text-center">
          <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-orange-500 border-r-transparent" />
          <p className="mt-4 text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  return <Navigate to={user ? (isSuperAdmin ? "/admin" : `/u/${user.uid}`) : "/auth"} replace />;
}
