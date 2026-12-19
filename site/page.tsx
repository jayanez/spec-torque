import { PRODUCT_VERSION } from '../src/version.js';
import { TOOLS } from '../scripts/mcp-routes.mjs';
import { basePath, bookingReportPath, hostedPath, hostedServerUrl, languagePath, origin, planningReportPath, repository, stableFiles, termsPath, type SiteLanguage } from './config.js';
import { copy, galleryShots, hostGroups, links } from './copy.js';
import type { Demo } from './demo.js';
import type { Planning as PlanningExample } from './planning.js';

type Props = { language: SiteLanguage; demo: Demo; planning: PlanningExample };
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

/** `home` prefixes the section anchors on pages other than the home page; `locales` are the two language versions of the current page. */
function Header({ language, text, home = '', locales = languagePath }: { language: SiteLanguage; text: Copy; home?: string; locales?: Record<SiteLanguage, string> }) {
  return <header className="site-header">
    <div className="wrap header-inner">
      <Brand language={language} />
      <nav className="main-nav" aria-label={text.navigation}>
        <a href={home + '#planning'}>{text.planningLink}</a>
        <a href={home + '#workflow'}>{text.workflowLink}</a>
        <a href={home + '#integrations'}>{text.integrationsLink}</a>
        <a href={links.docs[language]}>{text.docsLink} <Arrow direction="↗" /></a>
      </nav>
      <div className="header-actions">
        <nav className="locale-switch" aria-label={text.languages}>
          <a lang="en" hrefLang="en" href={locales.en} aria-label="EN English" aria-current={language === 'en' ? 'page' : undefined}>EN</a>
          <a lang="es" hrefLang="es" href={locales.es} aria-label="ES Español" aria-current={language === 'es' ? 'page' : undefined}>ES</a>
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
        <Metric value={TOOLS.length} {...text.metrics.tools} />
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

function Location({ at }: { at: string }) {
  return <code className="file-location">{at}</code>;
}

function PlanningReview({ language, planning, text }: { language: SiteLanguage; planning: PlanningExample; text: Copy }) {
  const c = text.planning;
  const panels = [
    { title: c.statusTitle, description: c.statusDescription, body: <ul className="planning-list" role="list">{planning.units.map(unit =>
      <li key={unit.title}>
        <strong>{unit.title}</strong>
        {unit.state && <span className="planning-meta"><code>{unit.state.value}</code> · <Location at={unit.state.at} /></span>}
        <span className="planning-meta">{c.tasks} <code>{unit.tasks ?? '?'}</code> · {unit.review}</span>
        {unit.issues.map(issue => <span key={issue.at} className="planning-issue"><span className="finding-icon" aria-hidden="true">!</span>{issue.text} · <Location at={issue.at} /></span>)}
        {unit.next && <span className="planning-meta">→ {unit.next}</span>}
      </li>)}</ul> },
    { title: c.roadmapTitle, description: c.roadmapDescription, body: <ol className="planning-list" role="list">{planning.levels.map((level, index) =>
      <li key={index}>
        <span className="planning-level">{c.level} {index + 1}</span>
        {level.map(unit => <div key={unit.title}>
          <strong>{unit.title}</strong>
          {unit.after.map(link => <span key={link.at} className="planning-meta">{c.after} {link.title} · <Location at={link.at} /></span>)}
        </div>)}
      </li>)}</ol> },
    { title: c.impactTitle, description: c.impactDescription, body: <ul className="planning-list" role="list">{planning.affected.map(unit =>
      <li key={unit.title}>
        <strong>{unit.title}</strong>
        <span className="planning-meta">{unit.via ? <>← {c.through} {unit.via}</> : c.changed} · <Location at={unit.at} /></span>
      </li>)}</ul> },
  ];
  return <section className="section section-planning" id="planning" aria-labelledby="planning-title">
    <div className="wrap">
      <SectionHeading id="planning-title" label={c.label} title={c.title} intro={c.intro} />
      <div className="demo-workspace" data-demo="">
        <div className="demo-tabs" role="tablist" aria-label={c.label} hidden>
          {c.steps.map((label, index) =>
            <button type="button" className="demo-tab" role="tab" id={'planning-step-' + index}
              key={label} aria-controls={'planning-' + index} aria-selected={index === 0} tabIndex={index === 0 ? 0 : -1}>
              <span className="step-number" aria-hidden="true">{'0' + (index + 1)}</span><span>{label}</span>
            </button>,
          )}
        </div>
        {panels.map((panel, index) => <div className="demo-panel" id={'planning-' + index} key={panel.title}>
          <div className="panel-copy">
            <h3>{panel.title}</h3>
            <p>{panel.description}</p>
          </div>
          <div className="demo-evidence">
            <div className="panel-bar"><span>{c.roadmapFile}</span></div>
            {panel.body}
          </div>
        </div>)}
      </div>
      <div className="planning-notes">
        <p>{c.note}</p>
        <p>{c.formats}</p>
        <p>{c.interfaces}</p>
      </div>
      <div className="resource-links section-link">
        <a className="text-link" href={basePath + planningReportPath(language)} download>{c.json} <Arrow direction="↓" /></a>
        <a className="text-link" href={links.planning[language]}>{c.limits} <Arrow direction="↗" /></a>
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
      <div className="host-groups">{hostGroups.map(group => <div className="host-group" key={group.label.en}>
        <h3 className="host-group-label"><span aria-hidden="true" />{group.label[language]}</h3>
        <ul className="host-list" role="list">{group.hosts.map(host => {
          const name = typeof host.name === 'string' ? host.name : host.name[language];
          return <li key={name}>
            <div><h4><span className="host-logos" aria-hidden="true">{host.logos.map(logo =>
              <img key={logo} src={basePath + 'assets/logos/' + logo} width="24" height="24" alt="" />)}</span>{name}</h4><p>{host.description[language]}</p></div>
            <a className="text-link host-link" href={host.href ? host.href[language] : stableFiles + host.doc} aria-label={c.setup + ' · ' + name}>
              {c.setup} <Arrow direction="↗" />
            </a>
          </li>;
        })}</ul>
      </div>)}</div>
      <div className="resource-links section-link">
        <a className="text-link" href={links.compatibility}>{c.compatibility} <Arrow direction="↗" /></a>
        <a className="text-link" href={links.skills[language]}>{c.skills} <Arrow direction="↗" /></a>
      </div>
    </div>
  </section>;
}

function Gallery({ text }: { text: Copy }) {
  const c = text.gallery;
  return <section className="section section-gallery" id="gallery" aria-labelledby="gallery-title">
    <div className="wrap">
      <SectionHeading id="gallery-title" label={c.label} title={c.title} intro={c.intro} />
      <div className="gallery-viewer" data-demo="">
        <div className="gallery-tabs" role="tablist" aria-label={c.label} aria-orientation="vertical" hidden>
          {c.items.map((item, index) =>
            <button type="button" className="gallery-tab" role="tab" id={'gallery-tab-' + index} key={item.tab}
              aria-controls={'gallery-' + index} aria-selected={index === 0} tabIndex={index === 0 ? 0 : -1}>
              <img src={basePath + 'assets/logos/' + galleryShots[index].logo} width="20" height="20" alt="" />{item.tab}
            </button>,
          )}
        </div>
        {c.items.map((item, index) => {
          const shot = galleryShots[index];
          const src = basePath + 'assets/gallery/' + shot.image;
          return <figure className="gallery-panel" id={'gallery-' + index} key={item.caption}>
            <a className="gallery-shot" href={src} aria-label={c.open + ' · ' + item.caption}>
              <img src={src} alt={item.alt} loading={index === 0 ? undefined : 'lazy'} decoding="async" width={shot.width} height={shot.height} />
            </a>
            <figcaption><strong>{item.caption}</strong> {item.description}</figcaption>
          </figure>;
        })}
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

export function Page({ language, demo, planning }: Props) {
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
        <GuidedReview language={language} demo={demo} planning={planning} text={text} />
        <PlanningReview language={language} planning={planning} text={text} />
        <Workflow language={language} text={text} />
        <Integrations language={language} text={text} />
        <Gallery text={text} />
        <Trust text={text} />
        <Install language={language} text={text} />
      </main>
      <Footer language={language} text={text} />
    </body>
  </html>;
}

function Footer({ language, text }: { language: SiteLanguage; text: Copy }) {
  return <footer className="site-footer">
    <div className="wrap footer-inner">
      <Brand language={language} />
      <div className="footer-links">
        <a href={stableFiles + 'LICENSE'}>{text.footer.license}</a>
        <a href={termsPath[language]}>{text.footer.terms}</a>
        <a href={repository + '/releases/latest'}>{text.footer.releases}</a>
        <a href={repository}>{text.footer.github} <Arrow direction="↗" /></a>
      </div>
    </div>
  </footer>;
}

/** The page of the hosted MCP server: how to connect, its tools and limits. `tools` is the server's own tools/list (names and titles). */
export function HostedPage({ language, tools }: { language: SiteLanguage; tools: { name: string; title: string }[] }) {
  const text = copy[language];
  const c = text.hosted;
  const canonical = origin + hostedPath[language];
  const image = origin + basePath + 'assets/social-' + language + '.jpg';
  return <html lang={language}>
    <head>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="theme-color" content="#112d3a" />
      <title>{c.title}</title>
      <meta name="description" content={c.description} />
      <link rel="canonical" href={canonical} />
      <link rel="alternate" hrefLang="en" href={origin + hostedPath.en} />
      <link rel="alternate" hrefLang="es" href={origin + hostedPath.es} />
      <link rel="alternate" hrefLang="x-default" href={origin + hostedPath.en} />
      <meta property="og:type" content="website" />
      <meta property="og:url" content={canonical} />
      <meta property="og:title" content={c.title} />
      <meta property="og:description" content={c.description} />
      <meta property="og:image" content={image} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:locale" content={language === 'en' ? 'en_US' : 'es_ES'} />
      <meta name="twitter:card" content="summary_large_image" />
      <link rel="icon" href={icon} type="image/png" />
      <link rel="stylesheet" href={basePath + 'assets/site.css'} />
      <script type="module" src={basePath + 'assets/site.js'} />
    </head>
    <body>
      <a className="skip-link" href="#content">{text.skip}</a>
      <Header language={language} text={text} home={languagePath[language]} locales={hostedPath} />
      <main id="content" tabIndex={-1} className="hosted">
        <section className="section" aria-labelledby="hosted-title">
          <div className="wrap hosted-intro">
            <div>
              <p className="eyebrow"><span aria-hidden="true" />{c.label}</p>
              <h1 id="hosted-title">{c.headline}</h1>
              <p className="section-intro">{c.intro}</p>
              <ul className="hosted-facts" role="list">{c.facts.map(fact => <li key={fact}>{fact}</li>)}</ul>
            </div>
            <div className="install-terminal" data-copy-command="">
              <div className="terminal-bar">
                <span>{c.urlLabel}</span>
                <button type="button" className="copy-button" hidden data-copy={c.copiedUrl} data-copy-error={text.install.copyError}>{c.copyUrl}</button>
              </div>
              <div className="terminal-command"><span aria-hidden="true">→</span><code>{hostedServerUrl}</code></div>
              <div className="terminal-footer"><small>{c.browserNote}</small><small className="copy-status" role="status" /></div>
            </div>
          </div>
        </section>
        <section className="section section-workflow" aria-labelledby="hosted-connect">
          <div className="wrap">
            <h2 id="hosted-connect">{c.connectTitle}</h2>
            <ol className="workflow-list hosted-connect" role="list">{c.connect.map((client, index) => <li key={client.title}>
              <span className="workflow-index" aria-hidden="true">{'0' + (index + 1)}</span>
              <div><h3>{client.title}</h3>{client.steps.map(step => <p key={step}>{step}</p>)}</div>
            </li>)}</ol>
          </div>
        </section>
        <section className="section" aria-labelledby="hosted-tools">
          <div className="wrap">
            <div className="section-heading">
              <h2 id="hosted-tools">{c.toolsTitle}</h2>
              <p className="section-intro">{c.toolsIntro}</p>
            </div>
            <div className="hosted-table" role="region" aria-labelledby="hosted-tools" tabIndex={0}>
              <table>
                <thead><tr><th scope="col">{c.toolHeader.name}</th><th scope="col">{c.toolHeader.title}</th><th scope="col">{c.toolHeader.summary}</th></tr></thead>
                <tbody>{tools.map(tool => <tr key={tool.name}>
                  <th scope="row"><code>{tool.name}</code></th>
                  <td>{tool.title}</td>
                  <td>{c.tools[tool.name]}</td>
                </tr>)}</tbody>
              </table>
            </div>
          </div>
        </section>
        <section className="section section-install" aria-labelledby="hosted-use">
          <div className="wrap hosted-columns">
            <div>
              <h2 id="hosted-use">{c.promptsTitle}</h2>
              <ol className="hosted-list" role="list">{c.prompts.map(prompt => <li key={prompt}>{prompt}</li>)}</ol>
            </div>
            <div>
              <h2>{c.limitsTitle}</h2>
              <ul className="hosted-list" role="list">{c.limits.map(limit => <li key={limit}>{limit}</li>)}</ul>
            </div>
          </div>
        </section>
        <section className="section section-trust" aria-labelledby="hosted-privacy">
          <div className="wrap">
            <h2 id="hosted-privacy">{c.privacyTitle}</h2>
            <div className="trust-grid hosted-trust">
              <div><p>{c.privacy}</p><a className="text-link" href={stableFiles + 'docs/privacy.md#hosted-mcp-server-optional'}>{c.privacyLink} <Arrow direction="↗" /></a><a className="text-link" href={termsPath[language]}>{c.termsLink} <Arrow /></a></div>
              <div><p>{c.support}</p><a className="text-link" href={repository + '/issues'}>{c.supportLink} <Arrow direction="↗" /></a></div>
              <div className="hosted-more"><a className="text-link" href={stableFiles + 'docs/hosted-mcp.md'}>{c.guideLink} <Arrow direction="↗" /></a><a className="text-link" href={links.install[language]}>{c.localLink} <Arrow direction="↗" /></a></div>
            </div>
          </div>
        </section>
      </main>
      <Footer language={language} text={text} />
    </body>
  </html>;
}

/** The terms of use of the hosted MCP server; docs/terms.md holds the same text in English. */
export function TermsPage({ language }: { language: SiteLanguage }) {
  const text = copy[language];
  const c = text.terms;
  const canonical = origin + termsPath[language];
  return <html lang={language}>
    <head>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="theme-color" content="#112d3a" />
      <title>{c.title}</title>
      <meta name="description" content={c.description} />
      <link rel="canonical" href={canonical} />
      <link rel="alternate" hrefLang="en" href={origin + termsPath.en} />
      <link rel="alternate" hrefLang="es" href={origin + termsPath.es} />
      <link rel="alternate" hrefLang="x-default" href={origin + termsPath.en} />
      <link rel="icon" href={icon} type="image/png" />
      <link rel="stylesheet" href={basePath + 'assets/site.css'} />
      <script type="module" src={basePath + 'assets/site.js'} />
    </head>
    <body>
      <a className="skip-link" href="#content">{text.skip}</a>
      <Header language={language} text={text} home={languagePath[language]} locales={termsPath} />
      <main id="content" tabIndex={-1} className="hosted terms">
        <section className="section" aria-labelledby="terms-title">
          <div className="wrap">
            <p className="eyebrow"><span aria-hidden="true" />{c.label}</p>
            <h1 id="terms-title">{c.headline}</h1>
            <p className="section-intro">{c.intro}</p>
            <p><small>{c.updated}</small></p>
            {c.sections.map(section => <section key={section.title} className="terms-section">
              <h2>{section.title}</h2>
              <p>{section.body}</p>
            </section>)}
            <div className="hosted-more">
              <a className="text-link" href={stableFiles + 'docs/privacy.md#hosted-mcp-server-optional'}>{c.privacyLink} <Arrow direction="↗" /></a>
              <a className="text-link" href={stableFiles + 'SECURITY.md'}>{c.securityLink} <Arrow direction="↗" /></a>
              <a className="text-link" href={repository + '/issues'}>{c.supportLink} <Arrow direction="↗" /></a>
            </div>
          </div>
        </section>
      </main>
      <Footer language={language} text={text} />
    </body>
  </html>;
}
