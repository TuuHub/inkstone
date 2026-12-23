import { t } from '#core/shared/words.ts';

/** What the fields of a post are called, by the name before the language. */
export const FIELD_NAMES: Record<string, string> = {
  authors: t('Author'),
  title: t('Title'), excerpt: t('Excerpt'), seoTitle: t('Search title'), seoDescription: t('Search description'), slug: t('Address'), tags: t('Tags'), featured: t('Pin'), visibility: t('Visibility'),
  stage: t('Status'), deferred: t('Status'), credits: t('AI credits'), space: t('Space'), under: t('Space'), order: t('Space'), shareImage: t('Cover'), shareImageAlt: t('Cover'), shareImageCaption: t('Cover'), shareImageBy: t('Cover'), canonical: t('Original address'), noindex: t('Indexing'), comments: t('Comments'), langs: t('Language'), publishedAt: t('Date'), archivedAt: t('Archive'), sheet: t('Page setup'), numbering: t('Numbered headings'), facts: t('Details'), template: t('Template'), lang: t('Language'), own: t('Fields'),
};
