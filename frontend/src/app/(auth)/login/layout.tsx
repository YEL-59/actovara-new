import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Sign in to Actovara to track property compliance certificates, renewals and actions.',
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
