import type { Metadata, Viewport } from 'next';
import { SITE_URL } from '@/lib/config';
import '@fontsource/vazirmatn/arabic-400.css';
import '@fontsource/vazirmatn/arabic-500.css';
import '@fontsource/vazirmatn/arabic-700.css';
import '@fontsource/vazirmatn/latin-400.css';
import '@fontsource/lalezar/arabic-400.css';
import './globals.css';
import { AuthProvider } from '@/lib/auth';
import { CartProvider } from '@/lib/cart';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { ServiceWorker } from '@/components/ServiceWorker';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'آواژه — فروشگاه کتاب صوتی', template: '%s | آواژه' },
  description: 'کتاب صوتی و ویدیویی فارسی؛ خرید تکی یا عضویت ماهانه با ۲۰ کتاب در ماه.',
};

export const viewport: Viewport = { themeColor: '#7C3AED', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body>
        <AuthProvider>
          <CartProvider>
            <Header />
            <main>{children}</main>
            <Footer />
            <ServiceWorker />
          </CartProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
