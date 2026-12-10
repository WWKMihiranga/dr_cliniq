'use client';
import { Check, ChevronDown, CircleCheck, Copy, KeyRound, Lock, Mail, Printer } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { Field, FormMessage, Submit } from '@/components/ui/form';
import type { ActionState } from '@/lib/action-state';

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

export function SignInForm({ action, forgot }: { action: Action; forgot?: string }) {
  const [state, run] = useActionState(action, {});
  return (
    <form action={run} className="grid gap-5" noValidate>
      <Field name="email" label="Email" type="email" autoComplete="username" inputMode="email" state={state} />
      <Field
        name="password"
        label="Password"
        type="password"
        autoComplete="current-password"
        state={state}
        aside={
          forgot ? (
            // The padding keeps a full-size tap target without making the label's line taller.
            <Link href={forgot} className="textlink -my-3 py-3 text-sm">
              Forgot your password?
            </Link>
          ) : null
        }
      />
      <FormMessage state={state} />
      <Submit pending="Signing in">Sign in</Submit>
    </form>
  );
}

export function CodeForm({ action }: { action: Action }) {
  const [state, run] = useActionState(action, {});
  return (
    <form action={run} className="grid gap-5" noValidate>
      <Field
        name="code"
        label="Code"
        autoComplete="one-time-code"
        autoFocus
        className="input code-input"
        hint="6 digits from your authenticator app, or one of your recovery codes."
        state={state}
      />
      <FormMessage state={state} />
      <Submit pending="Checking">Continue</Submit>
    </form>
  );
}

/** A small button that copies text and says so for a moment. */
function CopyButton({ text, label, done = 'Copied' }: { text: string; label: string; done?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-plain btn-sm"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          },
          () => {},
        )
      }
    >
      {copied ? <Check className="size-4 text-success" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      <span aria-live="polite">{copied ? done : label}</span>
    </button>
  );
}

const STEPS = ['Open an authenticator app, such as Google Authenticator.', 'Scan this picture with the app.', 'Type the 6 digits the app shows.'];

export function EnrolForm({ action, qr, secret, next }: { action: Action; qr: string; secret: string; next: string }) {
  const [state, run] = useActionState(action, {});
  if (state.codes) {
    const codes = state.codes;
    return (
      <div className="grid gap-5">
        <div>
          <p role="status" className="flex items-center gap-2 font-semibold text-success">
            <CircleCheck className="size-5 flex-none" aria-hidden />
            Two-step sign in is on
          </p>
          <h2 className="mt-3">Save your recovery codes</h2>
        </div>
        <p className="border-s-4 border-warning ps-3">If you lose your phone, each code lets you in once. Write them down now. They are not shown again.</p>
        <div className="codes-sheet panel grid gap-4 p-4 sm:p-5">
          <p className="hidden font-semibold print:block">Dr Cliniq recovery codes</p>
          <ul className="codes-list num grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-x-6 gap-y-2.5 whitespace-nowrap font-mono text-[0.95rem] print:grid-cols-2">
            {codes.map((c) => (
              <li key={c} className="code-no">
                {c}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2 border-t border-base-300 pt-4 print:hidden">
            <CopyButton text={codes.join('\n')} label="Copy all" />
            <button type="button" className="btn btn-plain btn-sm" onClick={() => window.print()}>
              <Printer className="size-4" aria-hidden />
              Print
            </button>
          </div>
        </div>
        {/* Full navigation, so the new session is used everywhere. */}
        <a href={next} className="btn btn-primary w-full">
          I have saved them
        </a>
      </div>
    );
  }
  return (
    <form action={run} className="grid gap-5" noValidate>
      <div className="panel grid items-center gap-5 p-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:p-5">
        <ol className="grid gap-3 sm:order-2">
          {STEPS.map((s, i) => (
            <li key={s} className="flex gap-3">
              <span className="num grid size-6 flex-none place-items-center rounded-full bg-base-200 text-sm font-semibold text-primary">{i + 1}</span>
              <span className="pt-px text-pretty">{s}</span>
            </li>
          ))}
        </ol>
        <div
          role="img"
          aria-label="Setup picture to scan"
          className="w-36 [&_svg]:block [&_svg]:h-auto [&_svg]:w-full justify-self-center rounded-lg border border-base-300 bg-white p-2.5 sm:w-40 sm:justify-self-start"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG is generated on our server from our own secret
          dangerouslySetInnerHTML={{ __html: qr }}
        />
      </div>
      <details className="disclose group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold [&::-webkit-details-marker]:hidden">
          <KeyRound className="size-4 text-mute" aria-hidden />
          Cannot scan it?
          <ChevronDown className="size-4 text-mute transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
        </summary>
        <div className="grid gap-2 pb-1">
          <p className="text-sm text-mute">Type this key into the app instead:</p>
          <div className="flex flex-wrap items-center gap-2">
            <code data-testid="totp-secret" className="rounded-[var(--radius-field)] border border-base-300 bg-base-200 px-3 py-2 font-mono text-sm">
              {/* Groups of four are easier to type; the gaps are spacing only, so copying gives the key as it is. */}
              {secret.match(/.{1,4}/g)?.map((g, n) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the groups are fixed for this key
                <span key={n} className="inline-block me-[0.6ch] last:me-0">
                  {g}
                </span>
              ))}
            </code>
            <CopyButton text={secret} label="Copy" />
          </div>
        </div>
      </details>
      <Field name="code" label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="input code-input" state={state} />
      <FormMessage state={state} />
      <Submit pending="Checking">Turn on</Submit>
    </form>
  );
}

/** The email a link was made for: shaped like the fields around it, but grey and locked, so it reads as fixed. */
function LockedEmail({ email }: { email: string }) {
  return (
    <div>
      <p className="mb-1.5 font-semibold">Email</p>
      <p className="flex min-h-[2.875rem] items-center gap-3 rounded-[var(--radius-field)] border border-base-300 bg-base-200 px-3.5 py-2">
        <Mail className="size-4 shrink-0 text-mute" aria-hidden />
        <span className="min-w-0 flex-1 break-all">{email}</span>
        <Lock className="size-4 shrink-0 text-mute" aria-hidden />
        <span className="sr-only">(cannot be changed)</span>
      </p>
    </div>
  );
}

export function JoinForm({ action, token, email }: { action: Action; token: string; email: string }) {
  const [state, run] = useActionState(action, {});
  return (
    <form action={run} className="grid gap-5" noValidate>
      <input type="hidden" name="token" value={token} />
      <LockedEmail email={email} />
      <Field name="name" label="Your full name" autoComplete="name" state={state} />
      <Field
        name="password"
        label="Choose a password"
        type="password"
        autoComplete="new-password"
        hint="At least 10 characters, with a capital letter, a small letter, a number and a symbol."
        state={state}
      />
      <FormMessage state={state} />
      {/* The button and what it agrees to read as one group. */}
      <div className="grid gap-3">
        <Submit pending="Creating">Create my account</Submit>
        <p className="text-sm text-pretty text-mute">
          By creating your account you agree to the{' '}
          <Link href="/terms" target="_blank" className="textlink">
            terms
          </Link>
          . See the{' '}
          <Link href="/privacy" target="_blank" className="textlink">
            privacy notice
          </Link>
          .
        </p>
      </div>
    </form>
  );
}

const RULE = 'At least 10 characters, with a capital letter, a small letter, a number and a symbol.';

export function ForgotForm({ action }: { action: Action }) {
  const [state, run] = useActionState(action, {});
  return (
    <form action={run} className="grid gap-5" noValidate>
      <Field name="email" label="Email" type="email" autoComplete="username" inputMode="email" state={state} />
      <FormMessage state={state} />
      <Submit pending="Sending">Send the link</Submit>
    </form>
  );
}

export function ResetForm({ action, token, email }: { action: Action; token: string; email: string }) {
  const [state, run] = useActionState(action, {});
  return (
    <form action={run} className="grid gap-5" noValidate>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
      <LockedEmail email={email} />
      <Field name="password" label="New password" type="password" autoComplete="new-password" hint={RULE} state={state} />
      <FormMessage state={state} />
      <Submit pending="Saving">Save password</Submit>
    </form>
  );
}

/** Two presses: the passwords, then a one-time code. The passwords wait in this page, not on the server. */
export function ChangePasswordForm({ action }: { action: Action }) {
  const [state, run] = useActionState(action, {});
  const [draft, setDraft] = useState<{ current: string; password: string } | null>(null);
  const asking = Boolean(state.codeFrom && draft);
  const keep = (e: React.FormEvent<HTMLFormElement>) => {
    if (asking) return;
    const f = new FormData(e.currentTarget);
    setDraft({ current: String(f.get('current') ?? ''), password: String(f.get('password') ?? '') });
  };
  if (asking && draft) {
    return (
      <form action={run} className="mt-4 grid gap-4" noValidate>
        <input type="hidden" name="current" value={draft.current} />
        <input type="hidden" name="password" value={draft.password} />
        {state.message ? (
          <p role="status" className="border-s-4 border-accent ps-3">
            {state.message}
          </p>
        ) : null}
        <Field
          name="code"
          label={state.codeFrom === 'app' ? 'Code from your app' : 'Code from the email'}
          inputMode={state.codeFrom === 'app' ? 'text' : 'numeric'}
          autoComplete="one-time-code"
          maxLength={19}
          hint={state.codeFrom === 'app' ? 'Or one of your recovery codes.' : undefined}
          state={state}
          autoFocus
        />
        <Submit className="btn btn-primary w-full">Change password</Submit>
        {/* The other ways out share one row under it; stacked on a phone. */}
        <div className="grid gap-3 sm:auto-cols-fr sm:grid-flow-col">
          {state.codeFrom === 'email' ? (
            <button type="submit" name="resend" value="1" formNoValidate className="btn btn-plain">
              Send a new code
            </button>
          ) : null}
          <button type="button" className="btn btn-plain" onClick={() => setDraft(null)}>
            Start again
          </button>
        </div>
      </form>
    );
  }
  return (
    <form action={run} onSubmit={keep} className="mt-4 grid gap-4" noValidate>
      <Field name="current" label="Password now" type="password" autoComplete="current-password" state={state} />
      <Field name="password" label="New password" type="password" autoComplete="new-password" hint={RULE} state={state} />
      <FormMessage state={state.codeFrom ? { ...state, message: undefined } : state} />
      <Submit className="btn btn-plain w-full">Change password</Submit>
    </form>
  );
}
