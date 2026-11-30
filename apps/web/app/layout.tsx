import type { Metadata, Viewport } from "next";
import type { CSSProperties } from "react";
import { Link } from "@scoutreporter/ui/i18n/navigation";
import Script from "next/script";
import { Sofia_Sans, Sofia_Sans_Semi_Condensed } from "next/font/google";
import "@scoutreporter/ui/styles/globals.css";
import { AttributeColorProvider } from "@scoutreporter/ui/components/AttributeColorConfig";
import { WeightProvider } from "@scoutreporter/ui/components/WeightConfig";
import { PlayersDataProvider } from "@scoutreporter/ui/components/PlayersDataProvider";
import { StaffDataProvider } from "@scoutreporter/ui/components/StaffDataProvider";
import { SquadDataProvider } from "@scoutreporter/ui/components/SquadDataProvider";
import { HighlightedAttributesProvider } from "@scoutreporter/ui/components/HighlightedAttributesConfig";
import { SiteHeader } from "@scoutreporter/ui/components/SiteHeader";
import { DesktopProvider } from "@scoutreporter/ui/desktop/DesktopProvider";
import { PlayerPanelProvider } from "@scoutreporter/ui/components/PlayerPanel";
import { CareerProvider } from "@scoutreporter/ui/components/CareerProvider";
import { SettingsProvider } from "@scoutreporter/ui/components/Settings";
import { DESKTOP_BUILD } from "@scoutreporter/ui/desktop/target";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { clientMessages } from "@scoutreporter/ui/i18n/messages";
import { UMAMI_BEFORE_SEND, UMAMI_SRC, UMAMI_WEBSITE_ID, umamiBeforeSendScript } from "@scoutreporter/core/analytics/umami";
import { DEFAULT_LOCALE, LOCALES } from "@scoutreporter/ui/i18n/locales";
import { localizePath } from "@scoutreporter/ui/i18n/paths";
import { LocaleAnalytics } from "@scoutreporter/ui/components/LocaleAnalytics";
import {
  AUTHOR,
  SITE_DESCRIPTION,
  SITE_KEYWORDS,
  SITE_NAME,
  SITE_TITLE,
  SITE_URL,
  currentLocale,
  localeAlternates,
  ogLocale,
} from "@/lib/site";

/* Sofia Sans: a UI face with sporty proportions and good tabular figures.
   The semi-condensed cut is used for table headers and section titles. */
const ui = Sofia_Sans({
  variable: "--font-ui",
  subsets: ["latin", "latin-ext"],
});

const uiCondensed = Sofia_Sans_Semi_Condensed({
  variable: "--font-ui-condensed",
  subsets: ["latin", "latin-ext"],
});

const baseMetadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: SITE_KEYWORDS,
  category: "games",
  authors: [{ name: AUTHOR.name, url: AUTHOR.url }],
  creator: AUTHOR.name,
  publisher: AUTHOR.name,
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    url: "/",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    creator: AUTHOR.twitter,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  },
  formatDetection: { telephone: false, email: false, address: false },
};

/**
 * The site's title and description (the home page's, and the default for any page without its own),
 * its canonical and hreflang alternates, and Open Graph locale, in the request's language.
 */
export async function generateMetadata(): Promise<Metadata> {
  const locale = await currentLocale();
  const t = await getTranslations({ locale, namespace: "meta.site" });
  const title = t("title");
  const description = t("description");
  return {
    ...baseMetadata,
    title: { default: title, template: `%s | ${SITE_NAME}` },
    description,
    alternates: localeAlternates("/", locale),
    openGraph: { ...baseMetadata.openGraph, title, description, locale: ogLocale(locale), url: localizePath("/", locale) },
    twitter: { ...baseMetadata.twitter, title, description },
  };
}

/** Languages whose URLs have a prefix (/da/...): Umami counts /da/players as /players. */
const UMAMI_SCRIPT = umamiBeforeSendScript(LOCALES.filter((l) => l !== DEFAULT_LOCALE));

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f5f6" },
    { media: "(prefers-color-scheme: dark)", color: "#162232" },
  ],
};

const FOOTER_LINKS = [
  { href: "/how-to-use", label: "setupGuide" },
  { href: "/faq", label: "faq" },
  { href: "/compare", label: "compare" },
] as const;

/** Sebastian Foder's project hub: serves the footer breadcrumb (`/badge.js`) and its live status. */
const PROJECT_HUB_ORIGIN = "https://sebastianfoder.com";
/** Breadcrumb highlight: the footer's ink color, not its muted text. */
const PROJECT_HUB_STYLE = { "--sf-hub-hi": "var(--color-ink)" } as CSSProperties;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  const messages = await getMessages();
  const t = await getTranslations("chrome.footer");
  return (
    <html lang={locale === "en" ? "en-GB" : locale}>
      <body className={`${ui.variable} ${uiCondensed.variable} antialiased`}>
        {/* Only the client namespaces go to the browser; page copy is rendered on the server. */}
        <NextIntlClientProvider locale={locale} messages={clientMessages(messages)}>
        <AttributeColorProvider>
          <WeightProvider>
            <PlayersDataProvider>
              <StaffDataProvider>
                <SquadDataProvider>
                  <CareerProvider>
                  <HighlightedAttributesProvider>
                    {/* Desktop app only: scanning FM and stored scans. A pass-through on the website. */}
                    <DesktopProvider>
                    {/* The page language as the Umami session's "locale" (page views drop the /da prefix). */}
                    {!DESKTOP_BUILD && <LocaleAnalytics />}
                    {/* Clicking a player opens them in a side panel (PlayerLink). */}
                    <PlayerPanelProvider>
                    {/* Settings (the gear in the header): weights, columns, look, and the desktop app's own. */}
                    <SettingsProvider>
                    <div className="flex min-h-screen flex-col">
                      <SiteHeader />
                      <main className="flex-1">{children}</main>
                      <footer className="border-t border-line">
                        <div className="mx-auto flex max-w-7xl flex-wrap items-start justify-between gap-x-6 gap-y-2 px-5 py-4 text-[13px] text-muted">
                          {/* Breadcrumb to Sebastian Foder's other projects, from sebastianfoder.com/badge.js. */}
                          {DESKTOP_BUILD ? (
                            <a href={PROJECT_HUB_ORIGIN} target="_blank" rel="noreferrer" className="link">
                              Scout Reporter · Sebastian Foder
                            </a>
                          ) : <sf-hub project="fm-scouting" style={PROJECT_HUB_STYLE} />}
                          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-4 gap-y-1">
                            {FOOTER_LINKS.map((l) => (
                              <Link key={l.href} href={l.href} className="link">
                                {t(l.label)}
                              </Link>
                            ))}
                            <a href={AUTHOR.url} target="_blank" rel="noreferrer" className="link">
                              GitHub
                            </a>
                            <a href="https://x.com/F1ngs" target="_blank" rel="noreferrer" className="link">
                              Twitter
                            </a>
                          </nav>
                        </div>
                      </footer>
                      {!DESKTOP_BUILD && <Script src={`${PROJECT_HUB_ORIGIN}/badge.js`} strategy="lazyOnload" />}
                    </div>
                    </SettingsProvider>
                    </PlayerPanelProvider>
                    </DesktopProvider>
                  </HighlightedAttributesProvider>
                  </CareerProvider>
                </SquadDataProvider>
              </StaffDataProvider>
            </PlayersDataProvider>
          </WeightProvider>
        </AttributeColorProvider>
        </NextIntlClientProvider>
        {/* Self-hosted Umami analytics for the website. data-domains
            skips localhost and Vercel previews; client-side navigations are tracked by the script itself. */}
        {!DESKTOP_BUILD && (
          <>
            <Script id="umami-before-send" strategy="beforeInteractive">
              {UMAMI_SCRIPT}
            </Script>
            <Script
              src={UMAMI_SRC}
              data-website-id={UMAMI_WEBSITE_ID}
              data-domains="fmscouting.sebastianfoder.com"
              data-before-send={UMAMI_BEFORE_SEND}
              strategy="afterInteractive"
            />
          </>
        )}
      </body>
    </html>
  );
}
