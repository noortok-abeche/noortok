import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { NoorTokUser, Wallet } from '@/lib/types';

interface AuthState {
  session: Session | null;
  profile: NoorTokUser | null;
  wallet: Wallet | null;
  isAdmin: boolean;
  loading: boolean;
  isNewUser: boolean;
}

interface AuthContextValue extends AuthState {
  signInWithPhone: (fullPhone: string, password: string) => Promise<{ error: string | null }>;
  signUpWithPhone: (fullPhone: string, displayName: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function phoneToEmail(phone: string): string {
  const cleaned = phone.replace(/[^0-9+]/g, '');
  return `${cleaned}@noortok.app`;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    session: null,
    profile: null,
    wallet: null,
    isAdmin: false,
    loading: true,
    isNewUser: false,
  });

  const syncUserRecord = useCallback(async (userId: string, phone: string, email: string, username: string) => {
    const { error } = await supabase.from('users').upsert({
      id: userId, phone, email, username,
    }, { onConflict: 'id' });
    return error;
  }, []);

  const loadProfileAndWallet = useCallback(async (userId: string): Promise<{ profile: NoorTokUser | null; wallet: Wallet | null; isAdmin: boolean }> => {
    const [{ data: userData }, { data: walletData }] = await Promise.all([
      supabase.from('noortok_users').select('*').eq('user_id', userId).maybeSingle(),
      supabase.from('wallets').select('*').eq('user_id', userId).maybeSingle(),
    ]);
    const profile = userData as NoorTokUser | null;
    return {
      profile,
      wallet: walletData as Wallet | null,
      isAdmin: profile?.is_admin ?? false,
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      if (session) {
        (async () => {
          await syncUserRecord(
            session.user.id,
            String(session.user.user_metadata?.phone ?? ''),
            session.user.email ?? '',
            String(session.user.user_metadata?.display_name ?? session.user.user_metadata?.full_name ?? ''),
          );
          const extra = await loadProfileAndWallet(session.user.id);
          if (!mounted) return;
          setState({ session, ...extra, loading: false, isNewUser: false } as AuthState);
        })();
      } else {
        setState({ session: null, profile: null, wallet: null, isAdmin: false, loading: false, isNewUser: false });
      }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      (async () => {
        if (session) {
          await syncUserRecord(
            session.user.id,
            String(session.user.user_metadata?.phone ?? ''),
            session.user.email ?? '',
            String(session.user.user_metadata?.display_name ?? session.user.user_metadata?.full_name ?? ''),
          );
          const extra = await loadProfileAndWallet(session.user.id);
          if (!mounted) return;
          setState({ session, ...extra, loading: false, isNewUser: false } as AuthState);
        } else {
          if (!mounted) return;
          setState({ session: null, profile: null, wallet: null, isAdmin: false, loading: false, isNewUser: false });
        }
      })();
    });
    return () => { mounted = false; sub.subscription.unsubscribe(); };
  }, [loadProfileAndWallet, syncUserRecord]);

  const createNoorTokUser = useCallback(async (userId: string, phone: string, displayName: string, email = '') => {
    await syncUserRecord(userId, phone, email, displayName);
    const { error: insertError } = await supabase.from('noortok_users').insert({
      user_id: userId, phone, display_name: displayName,
    });
    if (insertError) {
      await supabase.from('noortok_users').update({ phone, display_name: displayName }).eq('user_id', userId);
    }
    const extra = await loadProfileAndWallet(userId);
    setState((prev) => ({ ...prev, ...extra, isNewUser: true }));
  }, [syncUserRecord, loadProfileAndWallet]);

  const signInWithPhone = useCallback(async (fullPhone: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: phoneToEmail(fullPhone), password });
    if (error) return { error: 'رقم الهاتف أو كلمة المرور غير صحيحة' };
    return { error: null };
  }, []);

  const signUpWithPhone = useCallback(async (fullPhone: string, displayName: string, password: string) => {
    const { data, error } = await supabase.auth.signUp({
      email: phoneToEmail(fullPhone),
      password,
      options: { data: { phone: fullPhone, display_name: displayName } },
    });
    if (error) return { error: `تعذر إنشاء الحساب: ${error.message}` };
    if (data.user) await createNoorTokUser(data.user.id, fullPhone, displayName);
    return { error: null };
  }, [createNoorTokUser]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setState({ session: null, profile: null, wallet: null, isAdmin: false, loading: false, isNewUser: false });
  }, []);

  return (
    <AuthContext.Provider value={{ ...state, signInWithPhone, signUpWithPhone, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
