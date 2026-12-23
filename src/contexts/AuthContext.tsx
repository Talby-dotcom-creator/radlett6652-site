// src/contexts/AuthContext.tsx
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { MemberProfile } from "../types";
import { optimizedApi as api } from "../lib/optimizedApi";

interface AuthContextType {
  user: User | null;
  profile: MemberProfile | null;
  loading: boolean;
  isAdmin: boolean;
  needsPasswordReset?: boolean;
  signOut: () => Promise<void>;
  refreshProfile?: () => Promise<void>;
  forceRefresh?: () => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  loading: true,
  isAdmin: false,
  needsPasswordReset: false,
  signOut: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsPasswordReset, setNeedsPasswordReset] = useState(false);

  // Keep the profile bound to the current session, including while it loads.
  const currentUser = useRef<User | null>(null);
  const request = useRef(0);
  const mounted = useRef(false);

  const loadProfile = async (account: User) => {
    if (!mounted.current || currentUser.current?.id !== account.id) return;
    const ticket = ++request.current;
    setLoading(true);
    try {
      const prof = await api.getMemberProfile(account.id);
      if (mounted.current && request.current === ticket &&
          currentUser.current?.id === account.id) {
        setProfile(prof?.user_id === account.id ? prof : null);
      }
    } catch {
      if (mounted.current && request.current === ticket) setProfile(null);
    } finally {
      if (mounted.current && request.current === ticket) setLoading(false);
    }
  };

  useEffect(() => {
    mounted.current = true;
    currentUser.current = null;
    setLoading(true);
    let initialized = false;
    let pending: ReturnType<typeof setTimeout> | undefined;

    // INITIAL_SESSION also handles the session created by an email sign-in link.
    // No asynchronous Supabase work inside the auth event callback.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted.current) return;
      const account = session?.user ?? null;
      const changed = currentUser.current?.id !== account?.id;
      const first = !initialized;
      initialized = true;
      currentUser.current = account;
      setUser(account);

      if (!account) {
        ++request.current;
        if (pending !== undefined) clearTimeout(pending);
        setProfile(null);
        setNeedsPasswordReset(false);
        setLoading(false);
        return;
      }

      if (event === "PASSWORD_RECOVERY") setNeedsPasswordReset(true);
      else if (first || changed)
        setNeedsPasswordReset(!!account.app_metadata?.provider_token);

      if (first || changed) {
        ++request.current;
        if (pending !== undefined) clearTimeout(pending);
        setProfile(null);
        setLoading(true);
        pending = setTimeout(() => { void loadProfile(account); }, 0);
      } else if (event === "USER_UPDATED") {
        if (pending !== undefined) clearTimeout(pending);
        pending = setTimeout(() => { void loadProfile(account); }, 0);
      }
    });

    return () => {
      mounted.current = false;
      ++request.current;
      currentUser.current = null;
      if (pending !== undefined) clearTimeout(pending);
      subscription.unsubscribe();
    };
  }, []);

  const signOut = async () => {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      // SIGNED_OUT invalidates the pending profile request.
    } catch (err) {
      console.error("Error signing out", err);
    }
  };

  const refreshProfile = async () => {
    const account = currentUser.current;
    if (account) await loadProfile(account);
  };

  const forceRefresh = () => {
    const account = currentUser.current;
    if (account) void loadProfile(account);
    else {
      setProfile(null);
      setLoading(false);
    }
  };

  const isAdmin = profile?.role === "admin";

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        isAdmin,
        needsPasswordReset,
        signOut,
        refreshProfile,
        forceRefresh,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
