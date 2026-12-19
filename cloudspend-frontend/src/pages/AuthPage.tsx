import { SignIn, SignUp } from '@clerk/react';
import { Cloud } from 'lucide-react';
import { ThemeToggle } from '../components/ThemeToggle';

export function AuthPage({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12 dark:bg-slate-950">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <div className="mb-6 flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
          <Cloud className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            CloudSpend
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cloud Billing Analytics & Anomaly Intelligence
          </p>
        </div>
      </div>

      {mode === 'sign-in' ? (
        <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" />
      ) : (
        <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" />
      )}
    </div>
  );
}
