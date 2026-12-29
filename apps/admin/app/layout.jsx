import { Inter } from 'next/font/google'
import './globals.css'
import Providers from './providers'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })

export const metadata = {
  title: 'EaseCab Admin',
  robots: 'noindex, nofollow',
  icons: { icon: '/logo.png', apple: '/icons/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'EC Admin', statusBarStyle: 'default' },
}

// Saved choice wins; otherwise follow the phone/PC setting.
const THEME_BOOT = "try{var t=localStorage.getItem('ec-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}"

export const viewport = { themeColor: '#2563EB' }

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        {/* Sets dark mode before first paint so there is no white flash. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="font-sans antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
