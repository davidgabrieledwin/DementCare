import Image from 'next/image';
import Link from 'next/link';
import styles from './demencare.module.css';

const features = [
  {number:'01',title:'Personal Memory',description:'Access familiar information from approved, up-to-date personal records. When information cannot be confirmed, say so.',action:'Try a memory question'},
  {number:'02',title:'Daily Guidance',description:'Gentle scheduled prompts for meals, medication reminders and everyday routines. Acknowledge or postpone a prompt.',action:'Try a reminder'},
  {number:'03',title:'Caregiver Connection',description:'A simpler way to request support from someone familiar, with the person’s consent. The preview does not place real calls.',action:'Try the help preview'},
];
const questions = [
  ['Who is DemenCare designed for?','The initial concept focuses on people living with early- and middle-stage dementia and their authorised care partners. It should be adapted to the individual’s abilities and preferences.'],
  ['Can I try it without a physical device?','Yes. The caregiver workspace and patient preview use fictional data in this browser. They do not need hardware or Agora credentials.'],
  ['Does acknowledging a reminder confirm medication was taken?','No. It records only a response to the reminder, not medication intake or completion of a meal.'],
  ['What if a personal detail is missing?','The browser preview uses a deterministic lookup of approved records. Missing, outdated or conflicting information should be described as uncertain. The separate Agora voice lab is not connected to this store.'],
  ['Can I use it for real care?','No. This is a hackathon prototype, not a clinically validated product or emergency service. Use fictional information only.'],
];

function Wordmark(){return <Link href="/" className={styles.wordmark} aria-label="DemenCare home">demen<span>care.</span></Link>}

export default function Home() {
  return (
    <div className={styles.site}>
      <a className={styles.skip} href="#main-content">Skip to content</a>
      <header className={styles.header}>
        <div className={styles.nav}>
          <Wordmark/>
          <nav className={styles.links} aria-label="Main navigation">
            <a href="#about">Our purpose</a><a href="#features">The product</a><a href="#technology">Technology</a><a href="#faq">FAQ</a>
          </nav>
          <a className={styles.navButton} href="/caregiver">Caregiver portal <span aria-hidden="true">↗</span></a>
        </div>
      </header>
      <main id="main-content">
        <section className={styles.hero} aria-labelledby="hero-title">
          <div className={styles.heroCopy}>
            <div className={styles.kicker}><span className={styles.dot}/> Assistive technology / 001</div>
            <h1 id="hero-title">Make the<br/>everyday<br/><em>familiar.</em></h1>
            <p>A physical companion for people living with dementia. Supporting familiar routines, trusted memories and the people who matter.</p>
            <div className={styles.heroActions}>
              <a href="#features" className={styles.primary}>Discover DemenCare <span aria-hidden="true">↘</span></a>
              <a href="/voice" className={styles.textLink}>Open Mak&apos;s live companion <span aria-hidden="true">↗</span></a> <a href="/caregiver.html#patient" className={styles.textLink}>Patient preview (offline demo) <span aria-hidden="true">↗</span></a>
            </div>
            <small>Developed for the Physical AI Hackathon Malaysia.</small>
          </div>
          <figure className={styles.heroVisual}>
            <div className={styles.figureLabel}>FIG. 01 — COMPANION CONCEPT</div>
            <Image src="/demencare-companion.svg" width={340} height={350} alt="Illustrative physical companion with a large touchscreen displaying a lunch reminder, acknowledgement and postpone controls." priority sizes="(min-width: 1024px) 470px, (min-width: 768px) 360px, 85vw" className={styles.device}/>
            <figcaption className={styles.figureCaption}><span>Touch-first interface</span><span>ESP32-Mosaico concept</span></figcaption>
          </figure>
        </section>
        <div className={styles.partnerStrip}><span>BUILT WITH / TARGET HARDWARE</span><strong>Agora</strong><strong>ESPRESSIF</strong><span>PHYSICAL AI × HUMAN CARE</span></div>
        <section id="about" className={styles.purpose}>
          <div className={styles.label}>01 — Our purpose</div>
          <div><h2>Technology should make life more familiar, not more complicated.</h2><p>Remembering a visit. Following a daily routine. Reaching a family member. DemenCare is designed around the small, meaningful moments of everyday life, while respecting a person’s independence. Our initial focus is people living with early- and middle-stage dementia and their care partners.</p></div>
        </section>
        <section id="features" className={styles.features}>
          <div className={styles.sectionHead}><h2>Three ways we help.</h2><span className={styles.label}>02 — The product</span></div>
          {features.map(({number,title,description,action})=><article className={styles.feature} key={number}><span className={styles.label}>{number}</span><h3>{title}</h3><p>{description}</p><a href="/caregiver.html#patient" aria-label={action} title={action} className={styles.featureArrow}><span aria-hidden="true">↗</span></a></article>)}
          <p className={styles.featureNote}>Explore all three capabilities with Mary’s fictional profile. <a href="/caregiver.html#patient">Open the patient preview ↗</a></p>
        </section>
        <section className={styles.caregiver} id="care-partners">
          <div className={styles.careCopy}><span className={styles.label}>03 — For care partners</span><h2>Care continues.<br/>Even when you’re apart.</h2><p>Manage agreed routines, keep personal information current and review reminder interactions from one dedicated workspace.</p><a href="/caregiver" className={styles.lightButton}>Open live caregiver portal <span aria-hidden="true">↗</span></a></div>
          <div className={styles.dash} aria-label="Illustrative caregiver schedule">
            <div className={styles.dashTop}><strong>demencare / workspace</strong><span>Demo profile</span></div>
            <h3>Mary’s daily routine</h3><small>Illustrative schedule · Fictional data</small>
            <div className={styles.dashRows}>{[{time:'08:00',name:'Morning reminder',status:'Acknowledged'},{time:'12:30',name:'Lunch',status:'Scheduled'},{time:'18:00',name:'Family visit',status:'Scheduled'}].map(r=><div className={styles.dashRow} key={r.time}><strong>{r.time}</strong><span>{r.name}</span><span>{r.status}</span></div>)}</div>
            <p className={styles.dashNote}>Acknowledgement records an interaction, not medication intake.</p>
          </div>
        </section>
        <section className={styles.technology} id="technology">
          <div className={styles.sectionHead}><h2>Designed for real life.</h2><span className={styles.label}>04 — The technology</span></div>
          <div className={styles.techGrid}>
            <article><span className={styles.label}>01 / Physical</span><h3>ESP32-Mosaico</h3><p>The target companion combines touch, microphone and speaker. Hardware scheduling and offline operation still require validation.</p></article>
            <article><span className={styles.label}>02 / Conversational</span><h3>Agora</h3><p>Agora Conversational AI speaks reminders, answers only from caregiver-approved records through MCP tools, and Agora RTC connects Mak to her caregiver. The ESP-Mosaico shows the screens, takes touch and scans photo memory cards.</p><Link className={styles.textLink} href="/voice">Open Mak&apos;s companion ↗</Link></article>
            <article><span className={styles.label}>03 / Information</span><h3>Trusted records</h3><p>The browser demonstration uses local storage and deterministic personal-memory lookup. A shared authenticated database is not yet connected.</p></article>
          </div>
        </section>
        <section id="faq" className={styles.faq}>
          <div><span className={styles.label}>05 — Questions</span><h2>Built with care,<br/>explained clearly.</h2></div>
          <div>{questions.map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
        </section>
        <footer className={styles.footer}>
          <div className={styles.footerTop}><Wordmark/><p>A hackathon prototype. Not a clinically validated medical product, a diagnostic tool or a replacement for professional or family care. Browser reminders require an open page; live caregiver calls and hardware connectivity are not verified. Fictional data only.</p><a className={styles.textLink} href="#hero-title">Back to top ↑</a></div>
          <div className={styles.footerBottom}><span>PHYSICAL AI HACKATHON MALAYSIA</span><span>DEMENCARE / 001</span></div>
        </footer>
      </main>
    </div>
  );
}
