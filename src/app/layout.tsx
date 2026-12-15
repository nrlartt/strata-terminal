import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { WalletProvider } from '@/components/providers/WalletProvider';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'STRATA · Solana Liquidity-Adjusted Tail Risk & Optimal Execution Terminal',
  description:
    'Multi-asset Cornish-Fisher LVaR, Expected Shortfall, correlation contagion stress, and Almgren-Chriss optimal DEX liquidation engine for Solana portfolios.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="overflow-hidden font-sans antialiased selection:bg-cobalt-400/25 selection:text-cobalt-400">
        <WalletProvider>{children}</WalletProvider>
      </body>
    </html>
  );
}
