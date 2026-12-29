import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const SITE_ORIGIN = 'https://www.sohibulminsorclassic.com';

export interface RouteMeta {
  title: string;
  description: string;
  noIndex?: boolean;
}

const ROUTE_META: Record<string, RouteMeta> = {
  '/': {
    title: 'Sohibul Minsor Classic – Travel, Visa & Hajj/Umrah Agency',
    description:
      'Trusted Nigerian travel agency offering Hajj & Umrah packages, visa consultancy, flight reservations, and international study abroad admissions.',
  },
  '/about': {
    title: 'About Us | Sohibul Minsor Classic Ltd',
    description:
      'Learn about Sohibul Minsor Classic Ltd (RC: 8411491), our mission, leadership, and institutional partnerships with NIHOTOUR and Lincoln University College.',
  },
  '/services': {
    title: 'Travel, Visa & Flight Services | Sohibul Minsor Classic',
    description:
      'Explore our international travel services including work and study visa guidance, flight booking, corporate travel, and global documentation support.',
  },
  '/hajj-umrah': {
    title: 'Hajj & Umrah Pilgrimage Packages | Sohibul Minsor Classic',
    description:
      'Guided Hajj and Umrah packages from Nigeria with flights, Makkah and Madinah accommodation, visa processing, and dedicated spiritual support.',
  },
  '/scholarships': {
    title: 'Study Abroad & Scholarships | Sohibul Minsor Classic',
    description:
      'Discover international university admissions and scholarship opportunities in the UK, Malaysia, Turkey, Canada, and Europe with expert guidance.',
  },
  '/news': {
    title: 'News & Travel Updates | Sohibul Minsor Classic',
    description:
      'Read the latest travel advisories, Hajj & Umrah announcements, visa policy updates, and scholarship deadlines from Sohibul Minsor Classic.',
  },
  '/contact': {
    title: 'Contact Us | Sohibul Minsor Classic Ltd',
    description:
      'Reach Sohibul Minsor Classic in Ilorin, Kwara State by phone, WhatsApp, or email for a free travel, visa, Hajj & Umrah, or study abroad consultation.',
  },
  '/track-application': {
    title: 'Track Your Application | Sohibul Minsor Classic',
    description:
      'Check the real-time status of your Sohibul Minsor Classic visa, Hajj & Umrah, or study abroad service application using your SMC tracking code.',
  },
};

export function resolveRouteMeta(pathname: string): {
  title: string;
  description: string;
  canonicalUrl: string;
  noIndex: boolean;
} {
  const normalized = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  const isPrivate =
    normalized.startsWith('/admin') ||
    normalized === '/smc-dashboard' ||
    normalized === '/reset-password' ||
    normalized === '/unsubscribe';

  if (isPrivate) {
    return {
      title: 'Sohibul Minsor Classic',
      description: 'Sohibul Minsor Classic administration and account portal.',
      canonicalUrl: `${SITE_ORIGIN}${normalized}`,
      noIndex: true,
    };
  }

  if (normalized.startsWith('/news/')) {
    return {
      title: 'News & Travel Updates | Sohibul Minsor Classic',
      description:
        'Read the latest travel updates, Hajj & Umrah guides, and scholarship announcements from Sohibul Minsor Classic Ltd.',
      canonicalUrl: `${SITE_ORIGIN}${normalized}`,
      noIndex: false,
    };
  }

  const matched = ROUTE_META[normalized] || ROUTE_META['/'];
  return {
    title: matched.title,
    description: matched.description,
    canonicalUrl: `${SITE_ORIGIN}${normalized}`,
    noIndex: Boolean(matched.noIndex),
  };
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

export default function RouteSeoManager() {
  const { pathname } = useLocation();

  useEffect(() => {
    const meta = resolveRouteMeta(pathname);
    // Preserve custom article titles set by NewsDetailsPage once loaded
    if (!pathname.startsWith('/news/')) {
      document.title = meta.title;
    }
    upsertMeta('name', 'description', meta.description);
    upsertMeta('name', 'robots', meta.noIndex ? 'noindex, nofollow' : 'index, follow');
    upsertMeta('property', 'og:title', meta.title);
    upsertMeta('property', 'og:description', meta.description);
    upsertMeta('property', 'og:url', meta.canonicalUrl);
    upsertMeta('name', 'twitter:title', meta.title);
    upsertMeta('name', 'twitter:description', meta.description);
    upsertCanonical(meta.canonicalUrl);
  }, [pathname]);

  return null;
}
