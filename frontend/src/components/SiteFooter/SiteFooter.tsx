import { currentYear } from '../../lib/currentYear';
import { useData } from '../../lib/useData';
import styles from './SiteFooter.module.css';

type SettingsResponse = { settings: { key: string; value: string }[] };
type Props = { compact?: boolean; payments?: boolean; tone?: 'dark' | 'light' };

const setting = (data: SettingsResponse | undefined, key: string) => data?.settings.find((item) => item.key === key)?.value ?? '';
const phoneNumbers = (raw: string) => raw.split(/[,;·]+/).map((phone) => phone.trim()).filter(Boolean);
const phoneHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
const scrollToTop = () => {
  if (typeof window === 'undefined') return;
  window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
};

const exploreLinks = [
  { label: 'How it works', href: '/#how-it-works' },
  { label: 'Verify a receipt', href: '/receipt-verification' },
];

const accountLinks = [
  { label: 'Student login', href: '/log-in' },
  { label: 'Create account', href: '/create-account' },
];

const PhoneIcon = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7.5 4.5h2.1l1.2 3.2-1.6 1.3a13.7 13.7 0 0 0 5.8 5.8l1.3-1.6 3.2 1.2v2.1a2 2 0 0 1-2.1 2A15.8 15.8 0 0 1 5.5 6.6a2 2 0 0 1 2-2.1Z" /></svg>;
const MailIcon = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="5.5" width="17" height="13" rx="2.2" /><path d="m4.5 7 7.5 5.5L19.5 7" /></svg>;
const ShieldIcon = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3.5 19 6v5.3c0 4.2-2.9 7.4-7 9.2-4.1-1.8-7-5-7-9.2V6l7-2.5Z" /><path d="m9.2 12.1 1.9 1.9 3.8-3.8" /></svg>;
const UpIcon = () => <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 12.5v-9M4.5 7 8 3.5 11.5 7" /></svg>;

export function SiteFooter({ compact = false, payments = false, tone = 'dark' }: Props) {
  const { data } = useData<SettingsResponse>('settings');
  const name = setting(data, 'association_name') || 'NACOS';
  const phones = phoneNumbers(setting(data, 'contact_phones'));
  const email = setting(data, 'support_email').trim();
  const hasContact = phones.length > 0 || !!email;

  return <footer className={`${styles.footer} ${styles[tone]} ${compact ? styles.compact : ''}`}>
    <div className={styles.inner}>
      <div className={styles.identity}>
        <span className={styles.logos} aria-hidden="true">
          <img src="/assets/logos/NACOS-logo.svg" alt="" />
          <img src="/assets/logos/DELSU-logo.svg" alt="" />
        </span>
        <div className={styles.brand}>
          <strong>{name}</strong>
          <span className={styles.university}>Delta State University</span>
          {!compact && <p className={styles.statement}>Official dues, receipts and payment history for NACOS, Delta State University.</p>}
        </div>
      </div>

      {!compact && <div className={styles.links} role="navigation" aria-label="Footer navigation">
        <div className={styles.linkGroup}>
          <span className={styles.eyebrow}>Explore</span>
          <div className={styles.exploreLinks}>
            {exploreLinks.map((link) => <a key={link.href} href={link.href}>{link.label}</a>)}
          </div>
        </div>
        <div className={styles.linkGroup}>
          <span className={styles.eyebrow}>Account</span>
          <div className={styles.exploreLinks}>
            {accountLinks.map((link) => <a key={link.href} href={link.href}>{link.label}</a>)}
          </div>
        </div>
      </div>}

      {hasContact && <div className={styles.contact}>
        <span className={styles.eyebrow}>Need help?</span>
        <div className={styles.contactLinks}>
          {phones.map((phone) => <a key={phone} href={phoneHref(phone)}><PhoneIcon />{phone}</a>)}
          {email && <a href={`mailto:${email}`}><MailIcon />{email}</a>}
        </div>
      </div>}

      <div className={styles.meta}>
        <span className={styles.copyright}>© {currentYear()} {name} <span aria-hidden="true">·</span> Delta State University</span>
        <div className={styles.metaActions}>
          {payments && <span className={styles.security}><ShieldIcon /> Payments secured by Paystack</span>}
          <button type="button" className={styles.top} onClick={scrollToTop}>Back to top <UpIcon /></button>
        </div>
      </div>

      {!compact && <div className={styles.wordmark} aria-hidden="true"><span>NACOS</span><span className={styles.wordmarkOutline}>DUES</span></div>}
    </div>
  </footer>;
}
