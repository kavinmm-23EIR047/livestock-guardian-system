import '@fontsource-variable/inter';
import '@fontsource-variable/figtree';
import '@fontsource-variable/noto-sans-tamil';
import '@fontsource-variable/noto-sans-devanagari';
import '@fontsource-variable/noto-sans-telugu';
import '@fontsource-variable/noto-sans-kannada';
import '@fontsource-variable/noto-sans-malayalam';
import './globals.css';
import Providers from '@/components/providers';
import { LANGUAGE_SCRIPT } from '@/components/language-script';

export const metadata = { title: { default: 'Livestock Guardian', template: '%s | Livestock Guardian' }, description: 'Cattle health, GPS and dairy management for large farms' };
export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#0b1f3a' };

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: LANGUAGE_SCRIPT }} /></head>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
