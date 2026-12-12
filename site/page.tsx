import { PRODUCT_VERSION } from '../src/version.js';
import { basePath, bookingReportPath, languagePath, origin, repository, stableFiles, type SiteLanguage } from './config.js';
import { copy, hosts, links } from './copy.js';
import type { Demo } from './demo.js';

type Props = { language: SiteLanguage; demo: Demo };
type Copy = typeof copy.en;
const command = 'npx -y spectorque@latest serve --root .';
const icon = basePath + 'assets/icon.png';

function Arrow({ direction = '→' }: { direction?: '→' | '↗' | '↓' }) {
  const orientation = direction === '↗' ? ' arrow-external' : direction === '↓' ? ' arrow-down' : '';
  return <span aria-hidden="true" className={'arrow' + orientation} />;
}

function Brand({ language }: { language: SiteLanguage }) {
  return <a className="brand" href={languagePath[language]}>
    <img src={icon} width="34" height="34" alt="" />
    <span>SpecTorque</span>
  </a>;
}

function Header({ language, text }: { language: SiteLanguage; text: Copy }) {
  return <header className="site-header">
    <div className="wrap header-inner">
      <Brand language={language} />
      <nav className="main-nav" aria-label={text.navigation}>
        <a href="#workflow">{text.workflowLink}</a>
        <a href="#integrations">{text.integrationsLink}</a>
        <a href={links.docs[language]}>{text.docsLink} <Arrow direction="↗" /></a>
      </nav>
      <div className="header-actions">
        <nav className="locale-switch" aria-label={text.languages}>
          <a lang="en" hrefLang="en" href={languagePath.en} aria-label="EN English" aria-current={language === 'en' ? 'page' : undefined}>EN</a>
          <a lang="es" hrefLang="es" href={languagePath.es} aria-label="ES Español" aria-current={language === 'es' ? 'page' : undefined}>ES</a>
        </nav>
        <a className="github-link" href={repository}>GitHub <Arrow direction="↗" /></a>
      </div>
    </div>
  </header>;
}

function SourceLines({ demo }: { demo: Demo }) {
  return <div className="source-lines">{demo.sourceLines.map(({ number, text }) =>
    <div key={number} className={number === demo.evidence.line ? 'source-line source-line-active' : 'source-line'}>
      <span className="line-number" aria-hidden="true">{number}</span>
      <code>{text || '\u00a0'}</code>
    </div>,
  )}</div>;
}

function FileLocation({ demo }: { demo: Demo }) {
  return <code className="file-location">{demo.evidence.path}:{demo.evidence.line}</code>;
}

function EvidenceFrame({ demo, text }: { demo: Demo; text: Copy }) {
  return <figure className="evidence-frame">
    <figcaption className="frame-heading">
      <span className="frame-title"><span className="frame-signal" aria-hidden="true" />{text.workbenchLabel}</span>
      <span className="frame-version">v{PRODUCT_VERSION}</span>
    </figcaption>
    <div className="frame-path">
      <span>{text.sourceEvidence}</span>
      <FileLocation demo={demo} />
    </div>
    <SourceLines demo={demo} />
    <div className="frame-finding">
      <span className="finding-icon" aria-hidden="true">!</span>
      <div>
        <p className="finding-kicker">{text.finding} <span aria-hidden="true">·</span> <code>{demo.practice}</code></p>
        <p className="finding-title">{demo.findingText}</p>
        <p className="finding-detail">{demo.suggestion}</p>
      </div>
    </div>
  </figure>;
}

function Metric({ value, title, detail }: { value: number; title: string; detail: string }) {
  return <li>
    <strong>{value}</strong>
    <div><p>{title}</p><small>{detail}</small></div>
  </li>;
}

function Hero({ demo, text }: { demo: Demo; text: Copy }) {
  return <>
    <section className="hero" aria-labelledby="headline">
      <div className="wrap hero-inner">
        <div className="hero-copy">
          <p className="eyebrow"><span aria-hidden="true" />{text.category}</p>
          <h1 id="headline">{text.headline} <em>{text.headlineAccent}</em></h1>
          <p className="hero-intro">{text.intro}</p>
          <div className="hero-actions">
            <a className="button button-gold" href="#demo">{text.demoAction} <Arrow direction="↓" /></a>
            <a className="button button-quiet" href="#install">{text.installAction} <Arrow /></a>
          </div>
        </div>
        <EvidenceFrame demo={demo} text={text} />
      </div>
    </section>
    <div className="metric-band">
      <ul className="wrap metrics" role="list">
        <Metric value={demo.practiceCount} {...text.metrics.practices} />
        <Metric value={demo.dimensionCount} {...text.metrics.dimensions} />
        <Metric value={1} {...text.metrics.engine} />
      </ul>
    </div>
  </>;
}

function SectionHeading({ id, label, title, intro }: { id: string; label: string; title: string; intro?: string }) {
  return <div className="section-heading">
    <p className="eyebrow"><span aria-hidden="true" />{label}</p>
    <h2 id={id}>{title}</h2>
    {intro && <p className="section-intro">{intro}</p>}
  </div>;
}

function GuidedReview({ demo, language, text }: Props & { text: Copy }) {
  const c = text.demo;
  return <section className="section section-demo" id="demo" aria-labelledby="demo-title">
    <div className="wrap">
      <SectionHeading id="demo-title" label={c.label} title={c.title} intro={c.intro} />
      <div className="demo-workspace" data-demo="">
        <div className="demo-tabs" role="tablist" aria-label={c.label} hidden>
          {c.steps.map((label, index) =>
            <button type="button" className="demo-tab" role="tab" id={'step-' + index}
              key={label} aria-controls={'review-' + index} aria-selected={index === 0} tabIndex={index === 0 ? 0 : -1}>
              <span className="step-number" aria-hidden="true">{'0' + (index + 1)}</span><span>{label}</span>
            </button>,
          )}
        </div>
        <div className="demo-panel" id="review-0">
          <div className="panel-copy">
            <h3 id="review-finding">{c.inspectTitle}</h3>
            <p>{c.inspectDescription}</p>
            <a className="text-link" href={demo.sourceUrl}>{text.sourceLink} <Arrow direction="↗" /></a>
          </div>
          <div className="demo-evidence">
            <div className="panel-bar"><FileLocation demo={demo} /></div>
            <SourceLines demo={demo} />
            <p className="panel-finding"><span className="finding-icon" aria-hidden="true">!</span>{demo.findingText}</p>
          </div>
        </div>
        <div className="demo-panel" id="review-1">
          <div className="panel-copy">
            <h3 id="review-change">{c.compareTitle}</h3>
            <p>{c.compareDescription}</p>
          </div>
          <div className="proposal">
            <div className="panel-bar"><FileLocation demo={demo} /></div>
            <div className="diff-row diff-before"><span>{c.original}</span><del>{demo.proposal.original}</del></div>
            <div className="diff-row diff-after"><span>{c.proposed}</span><ins>{demo.proposal.replacement}</ins></div>
          </div>
        </div>
        <div className="demo-panel" id="review-2">
          <div className="panel-copy">
            <h3 id="review-export">{c.reportTitle}</h3>
            <p>{c.reportDescription}</p>
            <div className="downloads">
              <a className="button button-primary" href={basePath + bookingReportPath(language, 'md')} download>{c.markdown} <Arrow direction="↓" /></a>
              <a className="button button-outline" href={basePath + bookingReportPath(language, 'json')} download>{c.json} <Arrow direction="↓" /></a>
            </div>
          </div>
          <div className="report-card">
            <div className="panel-bar"><span className="open-indicator" aria-hidden="true" />{c.decision}</div>
            <p><code>{demo.decision.text}</code></p>
            <dl className="report-meta">
              <div><dt>{c.revision}</dt><dd><code>{demo.report.id.slice(0, 12)}</code></dd></div>
              <div><dt>{c.engine}</dt><dd><code>{demo.report.engineVersion}</code></dd></div>
              <div><dt>{c.rubric}</dt><dd><code>{demo.report.rubricVersion}</code></dd></div>
            </dl>
          </div>
        </div>
      </div>
    </div>
  </section>;
}

function Workflow({ language, text }: { language: SiteLanguage; text: Copy }) {
  const c = text.workflow;
  return <section className="section section-workflow" id="workflow" aria-labelledby="workflow-title">
    <div className="wrap">
      <SectionHeading id="workflow-title" label={c.label} title={c.title} intro={c.intro} />
      <ol className="workflow-list" role="list">
        {c.items.map((item, index) => <li key={item.title}>
          <span className="workflow-index" aria-hidden="true">{'0' + (index + 1)}</span>
          <div><h3>{item.title}</h3><p>{item.description}</p><p className="workflow-detail">{item.detail}</p></div>
        </li>)}
      </ol>
      <a className="text-link section-link" href={links.engine[language]}>{c.link} <Arrow direction="↗" /></a>
    </div>
  </section>;
}

function Integrations({ text, language }: { text: Copy; language: SiteLanguage }) {
  const c = text.hosts;
  return <section className="section section-integrations" id="integrations" aria-labelledby="host-title">
    <div className="wrap">
      <SectionHeading id="host-title" label={c.label} title={c.title} intro={c.intro} />
      <ul className="host-list" role="list">{hosts.map(host => {
        const name = typeof host.name === 'string' ? host.name : host.name[language];
        return <li key={name}>
          <div><h3>{name}</h3><p>{host.description[language]}</p></div>
          <a className="text-link host-link" href={stableFiles + host.doc} aria-label={c.setup + ' · ' + name}>
            {c.setup} <Arrow direction="↗" />
          </a>
        </li>;
      })}</ul>
      <div className="resource-links section-link">
        <a className="text-link" href={links.compatibility}>{c.compatibility} <Arrow direction="↗" /></a>
        <a className="text-link" href={links.skills[language]}>{c.skills} <Arrow direction="↗" /></a>
      </div>
    </div>
  </section>;
}

function Trust({ text }: { text: Copy }) {
  const c = text.trust;
  return <section className="section section-trust" id="trust" aria-labelledby="trust-title">
    <div className="wrap">
      <SectionHeading id="trust-title" label={c.label} title={c.title} />
      <div className="trust-grid">{c.items.map(item => <div key={item.title}>
        <h3>{item.title}</h3>
        <p>{item.description}</p>
        <a className="text-link" href={item.href}>{item.link} <Arrow direction="↗" /></a>
      </div>)}</div>
    </div>
  </section>;
}

function Install({ language, text }: { language: SiteLanguage; text: Copy }) {
  const c = text.install;
  return <section className="section section-install" id="install" aria-labelledby="install-title">
    <div className="wrap install-inner">
      <div>
        <SectionHeading id="install-title" label={c.label} title={c.title} intro={c.description} />
        <a className="text-link" href={links.install[language]}>{c.guides} <Arrow direction="↗" /></a>
      </div>
      <div className="install-terminal" data-copy-command="">
        <div className="terminal-bar">
          <span>{c.terminal}</span>
          <button type="button" className="copy-button" hidden data-copy={c.copied} data-copy-error={c.copyError}>{c.copy}</button>
        </div>
        <div className="terminal-command"><span aria-hidden="true">$</span><code>{command}</code></div>
        <div className="terminal-footer"><small>{c.requirement}</small><small className="copy-status" role="status" /></div>
      </div>
    </div>
  </section>;
}

export function Page({ language, demo }: Props) {
  const text = copy[language];
  const title = language === 'en' ? 'SpecTorque — Specification review for AI SDLC' : 'SpecTorque — Revisión de especificaciones para el SDLC con IA';
  const canonical = origin + languagePath[language];
  const image = origin + basePath + 'assets/social-' + language + '.jpg';
  return <html lang={language}>
    <head>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="theme-color" content="#112d3a" />
      <title>{title}</title>
      <meta name="description" content={text.description} />
      <link rel="canonical" href={canonical} />
      <link rel="alternate" hrefLang="en" href={origin + languagePath.en} />
      <link rel="alternate" hrefLang="es" href={origin + languagePath.es} />
      <link rel="alternate" hrefLang="x-default" href={origin + languagePath.en} />
      <meta property="og:type" content="website" />
      <meta property="og:url" content={canonical} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={text.description} />
      <meta property="og:image" content={image} />
      <meta property="og:image:alt" content={'SpecTorque · ' + text.workbenchLabel} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:locale" content={language === 'en' ? 'en_US' : 'es_ES'} />
      <meta property="og:locale:alternate" content={language === 'en' ? 'es_ES' : 'en_US'} />
      <meta name="twitter:card" content="summary_large_image" />
      <link rel="icon" href={icon} type="image/png" />
      <link rel="stylesheet" href={basePath + 'assets/site.css'} />
      <script type="module" src={basePath + 'assets/site.js'} />
    </head>
    <body>
      <a className="skip-link" href="#content">{text.skip}</a>
      <Header language={language} text={text} />
      <main id="content" tabIndex={-1}>
        <Hero demo={demo} text={text} />
        <GuidedReview language={language} demo={demo} text={text} />
        <Workflow language={language} text={text} />
        <Integrations language={language} text={text} />
        <Trust text={text} />
        <Install language={language} text={text} />
      </main>
      <footer className="site-footer">
        <div className="wrap footer-inner">
          <Brand language={language} />
          <div className="footer-links">
            <a href={stableFiles + 'LICENSE'}>{text.footer.license}</a>
            <a href={repository + '/releases/latest'}>{text.footer.releases}</a>
            <a href={repository}>{text.footer.github} <Arrow direction="↗" /></a>
          </div>
        </div>
      </footer>
    </body>
  </html>;
}
