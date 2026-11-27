/**
 * One-time prompt after sign-in offering to set up a passkey (Face ID / fingerprint) on this device.
 */
import { useEffect, useState } from 'react';
import { KeyRound, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { hasPasskeyOnDevice, isPasskeyDeviceSupported, setUpPasskey } from '@/utils/passkeySession';

const DISMISS_KEY = 'ideal_passkey_prompt_dismissed';

export function PasskeySetupPrompt() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.auth.getSession();
      const userId = data.session?.user.id;
      if (!userId || hasPasskeyOnDevice(userId)) return;
      if (localStorage.getItem(DISMISS_KEY) === userId) return;
      if (!(await isPasskeyDeviceSupported())) return;
      if (!cancelled) setOpen(true);
    })();
    return () => { cancelled = true; };
  }, []);

  const dismiss = async () => {
    const { data } = await supabase.auth.getSession();
    if (data.session) localStorage.setItem(DISMISS_KEY, data.session.user.id);
    setOpen(false);
  };

  const setUp = async () => {
    setBusy(true);
    const res = await setUpPasskey();
    setBusy(false);
    if (res.success) {
      toast({ title: 'Passkey set up', description: 'Next time, tap "Sign in with Passkey" on this device.' });
      setOpen(false);
    } else {
      toast({ title: 'Passkey not set up', description: res.error, variant: 'destructive' });
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) dismiss(); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-primary" /> Sign in faster next time
          </DialogTitle>
          <DialogDescription>
            Set up a passkey so you can sign in on this device with Face ID or your fingerprint, without a password.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={dismiss} disabled={busy}>Not now</Button>
          <Button onClick={setUp} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Set up passkey
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
