/**
 * Device passkey sign-in.
 * After a normal sign-in, staff can set up a passkey (Face ID / fingerprint) on this device.
 * Signing out then "locks" the device instead of ending the session on the server, and the
 * passkey check unlocks it again. The session itself is still validated by the server on refresh.
 */
import { supabase } from '@/integrations/supabase/client';
import { enrolBiometric, verifyBiometric, getStoredBiometric, clearBiometric, isBiometricAvailable } from './biometric';

const KEY = 'ideal_passkey_session';

interface StoredPasskeySession {
  userId: string;
  userName?: string;
  refreshToken: string;
}

function read(): StoredPasskeySession | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as StoredPasskeySession) : null;
  } catch {
    return null;
  }
}

function write(v: StoredPasskeySession) {
  localStorage.setItem(KEY, JSON.stringify(v));
}

// Keep the saved refresh token current as the session rotates.
supabase.auth.onAuthStateChange((_event, session) => {
  const stored = read();
  if (stored && session?.user?.id === stored.userId && session.refresh_token) {
    write({ ...stored, refreshToken: session.refresh_token });
  }
});

export const isPasskeyDeviceSupported = isBiometricAvailable;

/** A passkey is set up on this device (optionally for a specific user). */
export function hasPasskeyOnDevice(userId?: string): boolean {
  const s = read();
  const b = getStoredBiometric();
  if (!s || !b || b.userId !== s.userId) return false;
  return userId ? s.userId === userId : true;
}

export function passkeyOwnerName(): string | undefined {
  return read()?.userName;
}

export async function setUpPasskey(): Promise<{ success: boolean; error?: string }> {
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session) return { success: false, error: 'Please sign in first.' };
  const name = session.user.email || session.user.phone || undefined;
  const res = await enrolBiometric(session.user.id, name);
  if (!res.success) return res;
  write({ userId: session.user.id, userName: name, refreshToken: session.refresh_token });
  return { success: true };
}

export function removePasskey() {
  localStorage.removeItem(KEY);
  clearBiometric();
}

/** Sign out. With a passkey on this device, lock locally so the passkey can unlock again. */
export async function signOutOrLock(): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (session && hasPasskeyOnDevice(session.user.id)) {
    const stored = read()!;
    write({ ...stored, refreshToken: session.refresh_token });
    // Clear the local session without revoking it on the server.
    await (supabase.auth as any)._removeSession();
    return;
  }
  await supabase.auth.signOut();
}

export async function signInWithDevicePasskey(): Promise<{ success: boolean; error?: string }> {
  const stored = read();
  if (!stored || !hasPasskeyOnDevice()) {
    return { success: false, error: 'No passkey on this device yet. Sign in with email, then set one up.' };
  }
  const check = await verifyBiometric();
  if (!check.success) return check;
  const { data, error } = await supabase.auth.refreshSession({ refresh_token: stored.refreshToken });
  if (error || !data.session) {
    removePasskey();
    return { success: false, error: 'Your passkey has expired. Sign in with email once and set it up again.' };
  }
  return { success: true };
}
