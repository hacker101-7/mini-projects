import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'ATLAS Capital — Architectural CFO Command Center',
  description:
    'A blueprint-styled commercial real estate & corporate finance simulator: 3D CAD viewport, multi-asset treasury, and CFO financial terminal.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
