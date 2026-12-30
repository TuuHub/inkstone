import type { PostFields } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';

/** What the fields of a post are called, by the name before the language. */
export const FIELD_NAMES: Record<string, string> = {
  authors: t('Author'),
  madeFrom: t('Translations'), keptBack: t('Kept back'),
  title: t('Title'), excerpt: t('Excerpt'), seoTitle: t('Search title'), seoDescription: t('Search description'), slug: t('Address'), tags: t('Tags'), featured: t('Pin'), visibility: t('Visibility'),
  stage: t('Status'), deferred: t('Status'), credits: t('AI credits'), space: t('Space'), under: t('Space'), order: t('Space'), shareImage: t('Cover'), shareImageAlt: t('Cover'), shareImageCaption: t('Cover'), shareImageBy: t('Cover'), cardOver: t('Share card'), canonical: t('Original address'), noindex: t('Indexing'), paywall: t('Paywall'), comments: t('Comments'), langs: t('Language'), publishedAt: t('Date'), archivedAt: t('Archive'), sheet: t('Page setup'), numbering: t('Numbered headings'), facts: t('Details'), follows: t('Template'), lang: t('Language'), own: t('Fields'),
};

export const LEVEL_NAMES: Record<PostFields['paywall'], string> = { paid: t('Paid readers'), members: t('Signed-up readers') };

/** What an agent gave with something it asks leave for, by its name for it. One that has no word here goes by that. */
export const GIVEN_NAMES: Record<string, string> = {
  name: t('Name'), icon: t('Icon'), logo: t('Icon'), accent: t('Accent'), languages: t('Language'), translate: t('Translate new posts'), authors: t('Authors'), font: t('Writing font'),
  music: 'Apple Music', credits: t('AI credits'), comments: t('Comments'), address: t('Post address'), translation: t('Translation address'), draft: t('Draft preview'), card: t('Share images'), card_theme: t('Share image look'), card_over: t('Title on cover'),
  hook: t('Deploy hook'), conventions_page: t('Writing conventions'), template: t('Template'), repository: t('Repository'), send_all: t('Send all posts'), site: t('Address of the site'), branch: t('Branch'), generator: t('Generator'), new_key: t('Access key@site'), drop_key: t('Revoke the access key'), notify: t('Notifications'), stop_notifying: t('Remove the notification'), try_notifying: t('Send test'), endpoint: t('Endpoint'), bucket: t('Bucket'), region: t('Region'), folder: t('Folder'), public: t('Public address'), shrink: t('Compress'), new_link: t('Reset link'),
  every: t('Back up'), keep: t('Keep@copies'), with_notes_under: t('With the notes under it'), tab_badge: t('Tab badge'), opens: t('Open at start'), post_list: t('Post list'), dates: t('Date format'), help_buttons: t('Help buttons'), reminders: t('Reminders'), join_reminders: t('Requests to join'), sidebar_hides: t('Hidden in {place}', { place: t('Sidebar') }), bar_hides: t('Hidden in {place}', { place: t('Top bar') }), insert_menu_hides: t('Hidden in {place}', { place: t('Insert menu') }), text_size: t('Font size'), line_height: t('Line height'), line_width: t('Line width'),
  indent: t('First-line indent'), space_between_scripts: t('Chinese–Latin spacing'), focus: t('Focus mode'), markdown_mode: t('Markdown mode'), length: t('Word count'), spelling: t('Spell check'), smart_punctuation: t('Smart punctuation'), full_width_signs: t('Full-width signs'), floating_tools: t('Floating tools'), agent_changes: t('Agent changes'), shortcuts: t('Shortcuts'), author: t('Author'),
  lang: t('Language'), out: t('Publish'), model: t('Model'), voice: t('Voice'), style: t('Reading style'), pronunciation: t('Pronunciation'), reads: t('What is read'), make_on_publish: t('Generate on publishing'), player: t('Player'), try: t('Preview text'),
};
