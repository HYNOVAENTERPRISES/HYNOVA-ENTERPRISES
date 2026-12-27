interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
}
interface D1Database { prepare(sql: string): D1Statement; }
interface Env { DB?: D1Database; }
interface PagesContext {
  request: Request;
  env: Env;
  next(): Promise<Response>;
}

const escapeHtml = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character] || character));

const upsertMeta = (html: string, selector: string, tag: string): string => {
  const expression = new RegExp('<meta[^>]*' + selector + '[^>]*>', 'i');
  return expression.test(html) ? html.replace(expression, tag) : html.replace('</head>', tag + '\n</head>');
};

export const onRequest = async (context: PagesContext): Promise<Response> => {
  const url = new URL(context.request.url);
  const match = url.pathname.match(/^\/resources\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/i);
  const response = await context.next();
  if (context.request.method !== 'GET' || !match || !context.env.DB || !response.ok) return response;
  if (!(response.headers.get('content-type') || '').includes('text/html')) return response;

  try {
    const article = await context.env.DB.prepare(`
      SELECT a.slug, a.title, a.description, a.category, a.intro, a.content_json,
             a.seo_title, a.seo_description, m.storage_key AS hero_image,
             m.alt_text AS hero_alt, a.published_at
      FROM resource_articles a
      LEFT JOIN media_assets m ON m.media_id = a.hero_media_id AND m.status = 'active'
      WHERE a.slug = ? AND a.status = 'published'
      LIMIT 1
    `).bind(match[1]).first<{
      slug: string; title: string; description: string; category: string; intro: string;
      content_json: string; seo_title: string; seo_description: string;
      hero_image: string | null; hero_alt: string | null; published_at: string | null;
    }>();
    if (!article) return response;

    let sections: Array<{ heading?: string; paragraphs?: string[]; bullets?: string[] }> = [];
    try {
      const parsed: unknown = JSON.parse(article.content_json || '[]');
      if (Array.isArray(parsed)) sections = parsed.slice(0, 200) as typeof sections;
    } catch { sections = []; }

    const title = article.seo_title?.trim() || article.title;
    const description = article.seo_description?.trim() || article.description;
    const canonical = `https://hynovaenterprises.com/resources/${article.slug}/`;
    const imageUrl = article.hero_image ? `https://hynovaenterprises.com/${article.hero_image.replace(/^\/+/, '')}` : 'https://hynovaenterprises.com/hynova-email-logo.webp';
    const body = sections.map((section) => `
      <section><h2>${escapeHtml(section.heading)}</h2>
      ${(Array.isArray(section.paragraphs) ? section.paragraphs : []).map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join('')}
      ${Array.isArray(section.bullets) && section.bullets.length ? `<ul>${section.bullets.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : ''}
      </section>`).join('');
    const staticArticle = `<main class="mx-auto max-w-4xl px-4 py-10" aria-label="Published HYNOVA resource">
      <nav><a href="/resources/">All resources</a></nav>
      <article><header><p>${escapeHtml(article.category)}</p>
      ${article.hero_image ? `<img src="/${escapeHtml(article.hero_image.replace(/^\/+/, ''))}" alt="${escapeHtml(article.hero_alt || article.title)}" style="width:100%;height:auto;aspect-ratio:16/9;object-fit:cover" />` : ''}
      <h1>${escapeHtml(article.title)}</h1><p>${escapeHtml(article.description)}</p></header>
      <p>${escapeHtml(article.intro)}</p>${body}
      <p><a href="/apartment-security-system-maintenance-nairobi/#assess-property">Assess My Property</a></p>
      </article></main>`;
    const structuredData = {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: article.title,
      description,
      mainEntityOfPage: canonical,
      image: imageUrl,
      datePublished: article.published_at || undefined,
      dateModified: article.published_at || undefined,
      author: { '@type': 'Organization', name: 'HYNOVA Enterprises', url: 'https://hynovaenterprises.com/' },
      publisher: { '@type': 'Organization', name: 'HYNOVA Enterprises', logo: { '@type': 'ImageObject', url: 'https://hynovaenterprises.com/hynova-email-logo.webp' } }
    };
    let html = await response.text();
    html = html.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(title)} | HYNOVA Enterprises</title>`);
    html = upsertMeta(html, 'name=["']description["']', `<meta name="description" content="${escapeHtml(description)}" />`);
    html = upsertMeta(html, 'property=["']og:title["']', `<meta property="og:title" content="${escapeHtml(title)}" />`);
    html = upsertMeta(html, 'property=["']og:description["']', `<meta property="og:description" content="${escapeHtml(description)}" />`);
    html = upsertMeta(html, 'property=["']og:url["']', `<meta property="og:url" content="${canonical}" />`);
    html = upsertMeta(html, 'property=["']og:image["']', `<meta property="og:image" content="${imageUrl}" />`);
    html = upsertMeta(html, 'name=["']twitter:title["']', `<meta name="twitter:title" content="${escapeHtml(title)}" />`);
    html = upsertMeta(html, 'name=["']twitter:description["']', `<meta name="twitter:description" content="${escapeHtml(description)}" />`);
    html = html.replace('</head>', `<link rel="canonical" href="${canonical}" /><script type="application/ld+json">${JSON.stringify(structuredData).replace(/</g, '\\u003c')}</script></head>`);
    html = html.replace('<div id="root"></div>', `<div id="root">${staticArticle}</div>`);
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400');
    return new Response(html, { status: response.status, statusText: response.statusText, headers });
  } catch {
    return response;
  }
};
