import React, { createContext, useContext, useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { isNativeApp } from '@/lib/mobile-native';
import type { Session, User } from '@supabase/supabase-js';
import type { Profile } from '@/types';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  isDemoMode: boolean;
  signUp: (
    email: string,
    password: string,
    fullName: string
  ) => Promise<{ error?: string; needsEmailConfirmation?: boolean }>;
  signIn: (email: string, password: string) => Promise<{ error?: string }>;
  signInAsDemo: () => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ error?: string }>;
  updateProfile: (data: Partial<Profile>) => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  profile: null,
  loading: true,
  isDemoMode: false,
  signUp: async () => ({}),
  signIn: async () => ({}),
  signInAsDemo: async () => ({}),
  signOut: async () => {},
  resetPassword: async () => ({}),
  updateProfile: async () => {},
});

export const DEFAULT_DEMO_USER_ID = 'demo-student-id-101';
const DEFAULT_DEMO_PROFILE: Profile = {
  id: DEFAULT_DEMO_USER_ID,
  full_name: 'Alex Morgan',
  email: 'alex.morgan@studyflow.edu',
  avatar_url: null,
  institution: 'Stanford University',
  course: 'Computer Science & Engineering',
  semester: 'Semester 5',
  created_at: new Date().toISOString(),
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDemoMode, setIsDemoMode] = useState(!isSupabaseConfigured);

  async function fetchProfile(userId: string) {
    if (!isSupabaseConfigured) {
      const stored = localStorage.getItem(`studyflow_profile_${userId}`);
      if (stored) {
        setProfile(JSON.parse(stored));
      } else {
        setProfile(DEFAULT_DEMO_PROFILE);
      }
      return;
    }

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();
      if (data && !error) {
        setProfile(data);
      }
    } catch (err) {
      console.warn('Failed to fetch profile from Supabase:', err);
    }
  }

  const activateLocalDemoUser = () => {
    const mockUser: User = {
      id: DEFAULT_DEMO_USER_ID,
      app_metadata: {},
      user_metadata: { full_name: DEFAULT_DEMO_PROFILE.full_name },
      aud: 'authenticated',
      created_at: new Date().toISOString(),
      email: DEFAULT_DEMO_PROFILE.email,
    } as User;

    let savedProfile = DEFAULT_DEMO_PROFILE;
    const storedProfile = localStorage.getItem(`studyflow_profile_${DEFAULT_DEMO_USER_ID}`);
    if (storedProfile) {
      try {
        savedProfile = JSON.parse(storedProfile);
      } catch {
        savedProfile = DEFAULT_DEMO_PROFILE;
      }
    }

    setSession(null);
    setUser(mockUser);
    setProfile(savedProfile);
    setIsDemoMode(true);
    localStorage.setItem(
      'studyflow_local_auth',
      JSON.stringify({ user: mockUser, profile: savedProfile })
    );
  };

  useEffect(() => {
    if (!isSupabaseConfigured) {
      const storedAuth = localStorage.getItem('studyflow_local_auth');
      if (storedAuth) {
        try {
          const parsed = JSON.parse(storedAuth);
          setUser(parsed.user);
          setProfile(parsed.profile);
          setIsDemoMode(true);
        } catch {
          activateLocalDemoUser();
        }
      } else {
        activateLocalDemoUser();
      }
      setLoading(false);
      return;
    }

    // Real Supabase Auth (with local demo session fallback)
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        setSession(session);
        setUser(session.user);
        setIsDemoMode(false);
        fetchProfile(session.user.id).finally(() => setLoading(false));
        return;
      }

      const storedAuth = localStorage.getItem('studyflow_local_auth');
      if (storedAuth) {
        try {
          const parsed = JSON.parse(storedAuth);
          if (parsed?.user?.id === DEFAULT_DEMO_USER_ID) {
            setUser(parsed.user);
            setProfile(parsed.profile || DEFAULT_DEMO_PROFILE);
            setIsDemoMode(true);
          }
        } catch {
          localStorage.removeItem('studyflow_local_auth');
        }
      }
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        localStorage.removeItem('studyflow_local_auth');
        setSession(session);
        setUser(session.user);
        setIsDemoMode(false);
        fetchProfile(session.user.id);
      } else if (event === 'SIGNED_OUT') {
        const storedAuth = localStorage.getItem('studyflow_local_auth');
        if (!storedAuth) {
          setSession(null);
          setUser(null);
          setProfile(null);
        }
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  async function signUp(email: string, password: string, fullName: string) {
    if (!isSupabaseConfigured) {
      const newId = `user_${Date.now()}`;
      const newUser: User = {
        id: newId,
        app_metadata: {},
        user_metadata: { full_name: fullName },
        aud: 'authenticated',
        created_at: new Date().toISOString(),
        email,
      } as User;
      const newProfile: Profile = {
        id: newId,
        full_name: fullName,
        email,
        avatar_url: null,
        institution: 'University',
        course: 'General Studies',
        semester: 'Semester 1',
        created_at: new Date().toISOString(),
      };
      setUser(newUser);
      setProfile(newProfile);
      localStorage.setItem('studyflow_local_auth', JSON.stringify({ user: newUser, profile: newProfile }));
      localStorage.setItem(`studyflow_profile_${newId}`, JSON.stringify(newProfile));
      return {};
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    });
    if (error) return { error: error.message };

    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return {
        error: 'An account with this email already exists. Please sign in or reset your password.',
      };
    }

    if (data.user && data.session) {
      localStorage.removeItem('studyflow_local_auth');
      setSession(data.session);
      setUser(data.user);
      setIsDemoMode(false);
      await supabase.from('profiles').upsert({
        id: data.user.id,
        full_name: fullName,
        email,
        created_at: new Date().toISOString(),
      });
      await fetchProfile(data.user.id);
      return {};
    }

    if (data.user && !data.session) {
      return { needsEmailConfirmation: true };
    }

    return {};
  }

  async function signIn(email: string, password: string) {
    if (!isSupabaseConfigured) {
      // Local sign in check or create
      const stored = localStorage.getItem('studyflow_local_auth');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.user?.email === email || email) {
          setUser(parsed.user);
          setProfile(parsed.profile);
          return {};
        }
      }
      const newId = `user_${Date.now()}`;
      const newUser: User = {
        id: newId,
        app_metadata: {},
        user_metadata: { full_name: email.split('@')[0] },
        aud: 'authenticated',
        created_at: new Date().toISOString(),
        email,
      } as User;
      const newProfile: Profile = {
        id: newId,
        full_name: email.split('@')[0],
        email,
        avatar_url: null,
        institution: 'University',
        course: 'Academics',
        semester: 'Semester 1',
        created_at: new Date().toISOString(),
      };
      setUser(newUser);
      setProfile(newProfile);
      localStorage.setItem('studyflow_local_auth', JSON.stringify({ user: newUser, profile: newProfile }));
      return {};
    }

    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: error.message };
    localStorage.removeItem('studyflow_local_auth');
    setIsDemoMode(false);
    return {};
  }

  async function signInAsDemo() {
    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: DEFAULT_DEMO_PROFILE.email,
          password: 'demo1234',
        });
        if (!error && data.user) {
          localStorage.removeItem('studyflow_local_auth');
          setSession(data.session);
          setUser(data.user);
          setIsDemoMode(false);
          await fetchProfile(data.user.id);
          return {};
        }
      } catch (err) {
        console.warn('Supabase demo sign-in unavailable, using local demo mode:', err);
      }
    }

    activateLocalDemoUser();
    return {};
  }

  async function signOut() {
    if (!isSupabaseConfigured || user?.id === DEFAULT_DEMO_USER_ID) {
      localStorage.removeItem('studyflow_local_auth');
      setSession(null);
      setUser(null);
      setProfile(null);
      return;
    }
    await supabase.auth.signOut();
    localStorage.removeItem('studyflow_local_auth');
    setProfile(null);
    setUser(null);
    setSession(null);
  }

  async function resetPassword(email: string) {
    if (!isSupabaseConfigured) {
      return {};
    }
    const redirectOrigin = isNativeApp()
      ? 'https://studyflow-student-app.vercel.app'
      : window.location.origin;
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${redirectOrigin}/reset-password`,
    });
    if (error) return { error: error.message };
    return {};
  }

  async function updateProfile(data: Partial<Profile>) {
    if (!user) return;
    const updated = { ...(profile || DEFAULT_DEMO_PROFILE), ...data };
    setProfile(updated);

    if (!isSupabaseConfigured || user.id === DEFAULT_DEMO_USER_ID) {
      localStorage.setItem(`studyflow_profile_${user.id}`, JSON.stringify(updated));
      localStorage.setItem('studyflow_local_auth', JSON.stringify({ user, profile: updated }));
      return;
    }

    try {
      const { error } = await supabase.from('profiles').update(data).eq('id', user.id);
      if (error) {
        console.warn('Could not update profile on Supabase:', error.message);
      }
    } catch (err) {
      console.warn('Could not update profile on Supabase:', err);
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        loading,
        isDemoMode,
        signUp,
        signIn,
        signInAsDemo,
        signOut,
        resetPassword,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
