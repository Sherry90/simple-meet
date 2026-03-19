import type { Metadata } from 'next';
import { ToastContainer } from '@/components/ui/Toast';
import './globals.css';

export const metadata: Metadata = {
  title: 'Simple Meet',
  description: 'WebRTC 화상회의',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko" className="dark">
      <body
        className="bg-surface-primary text-text-primary antialiased"
        style={{ fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" }}
      >
        {children}
        <ToastContainer />
      </body>
    </html>
  );
}
