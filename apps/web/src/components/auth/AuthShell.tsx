import type { ReactNode } from 'react';

interface AuthShellProps {
  children: ReactNode;
}

export function AuthShell({ children }: AuthShellProps) {
  return (
    <div className="auth-shell">
      <div className="auth-shell-bg" aria-hidden />
      <main className="auth-shell-main">{children}</main>
    </div>
  );
}
