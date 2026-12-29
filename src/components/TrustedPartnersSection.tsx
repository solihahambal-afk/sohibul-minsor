import React, { useState } from 'react';
import nihotourLogo from '../assets/images/nihotour_partner_logo_1798558481846.jpg';
import lincolnLogo from '../assets/images/lincoln_university_partner_logo_1798558483690.jpg';

interface PartnerItem {
  id: string;
  name: string;
  subtitle: string;
  category: string;
  logoSrc: string;
  logoAlt: string;
}

const PARTNERS: PartnerItem[] = [
  {
    id: 'nihotour',
    name: 'NIHOTOUR',
    subtitle: 'National Institute for Hospitality and Tourism',
    category: 'Hospitality & Tourism Partner',
    logoSrc: nihotourLogo,
    logoAlt: 'NIHOTOUR — National Institute for Hospitality and Tourism official logo',
  },
  {
    id: 'lincoln-university',
    name: 'Lincoln University College',
    subtitle: 'Global Academic & Study Abroad Institution',
    category: 'International Education Partner',
    logoSrc: lincolnLogo,
    logoAlt: 'Lincoln University College official logo',
  },
];

// Repeat the partner pair cleanly so a wide 1440px+ viewport stays continuously filled during rotation.
const TRACK_SEQUENCE: PartnerItem[] = [
  ...PARTNERS,
  ...PARTNERS,
  ...PARTNERS,
];

const PartnerCard: React.FC<{ partner: PartnerItem }> = ({ partner }) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <article className="w-[300px] sm:w-[340px] shrink-0 rounded-2xl border border-gray-200/80 bg-white p-6 transition-transform duration-200 hover:-translate-y-1 hover:border-gold-500/40 hover:shadow-lg hover:shadow-primary-900/5">
      <div className="flex h-32 w-full items-center justify-center rounded-xl bg-white px-4 py-2">
        {imgFailed ? (
          <div className="flex h-full w-full flex-col items-center justify-center rounded-lg bg-primary-50 px-4 text-center">
            <span className="font-serif text-lg font-bold text-primary-900">{partner.name}</span>
            <span className="mt-1 text-xs text-gray-500">{partner.category}</span>
          </div>
        ) : (
          <img
            src={partner.logoSrc}
            alt={partner.logoAlt}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="max-h-28 w-auto max-w-full object-contain"
          />
        )}
      </div>

      <div className="mt-4 border-t border-gray-100 pt-4 text-center">
        <h3 className="text-base font-bold text-primary-900">{partner.name}</h3>
        <p className="mt-1 text-xs leading-relaxed text-gray-600">{partner.subtitle}</p>
        <p className="mt-1.5 text-xs font-medium text-gold-600">{partner.category}</p>
      </div>
    </article>
  );
}

export default function TrustedPartnersSection() {
  return (
    <section
      aria-labelledby="trusted-partners-heading"
      className="relative overflow-hidden border-y border-gray-100 bg-white py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto mb-14 max-w-2xl text-center">
          <p className="text-sm font-semibold tracking-wider text-gold-600">
            Institutional Partnerships
          </p>
          <h2
            id="trusted-partners-heading"
            className="mt-2.5 text-balance font-serif text-3xl font-bold text-primary-900 sm:text-4xl md:text-5xl"
          >
            Our Trusted Partners &amp; Clients
          </h2>
          <div className="mx-auto mt-4 h-1.5 w-24 rounded-full bg-gold-500" />
          <p className="mt-5 text-base leading-relaxed text-gray-600">
            We collaborate with recognized hospitality and academic institutions to deliver credible travel standards and global study opportunities.
          </p>
        </div>
      </div>

      {/* Continuous rotating partner showcase (pauses smoothly on hover) */}
      <div className="partner-marquee-group relative mx-auto max-w-[1600px] overflow-hidden py-2">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-white to-transparent sm:w-28"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-white to-transparent sm:w-28"
        />

        <div className="partner-marquee-track">
          <div className="flex shrink-0 items-stretch gap-6 pr-6 sm:gap-8 sm:pr-8">
            {TRACK_SEQUENCE.map((partner, idx) => (
              <PartnerCard key={`primary-${partner.id}-${idx}`} partner={partner} />
            ))}
          </div>
          <div aria-hidden="true" className="flex shrink-0 items-stretch gap-6 pr-6 sm:gap-8 sm:pr-8">
            {TRACK_SEQUENCE.map((partner, idx) => (
              <PartnerCard key={`clone-${partner.id}-${idx}`} partner={partner} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
