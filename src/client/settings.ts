// Where each setting is, for the list beside them and for finding one by name.

import { plain } from '#core/shared/find.ts';
import { t } from '#core/shared/words.ts';
import type { IconName } from '#ui/icons.tsx';
import { allows, type World } from './library.tsx';
import { go, to, type Section } from './route.ts';
import { KIND } from './screen.ts';
import { isOwn, PARTS } from './shortcuts.ts';
import { isNarrow } from './ui/ui.tsx';

/** Whose each setting is: this person's, or everybody's who writes here. */
export const SCOPES: { name: string; sections: [Section, string, IconName][] }[] = [
  { name: t('Personal'), sections: [['account', t('Account'), 'user'], ['look', t('Appearance'), 'brush'], ['write', t('Writing'), 'pencil'], ['keys', t('Shortcuts'), 'keyboard'], ['remind', t('Reminders'), 'bell']] },
  { name: t('Workspace'), sections: [['site', t('Sites'), 'globe'], ['blocks', t('Blocks'), 'block'], ['ai', 'AI', 'spark'], ['speech', t('Speech'), 'wave'], ['team', t('Members and agents'), 'people'], ['data', t('Data'), 'disk']] },
];
/** The pages somebody may use: their own always, the library's with what it takes, and who gets in only as its owner. */
export function opensTo(world: World, section: Section): boolean {
  if (section === 'account' || section === 'look' || section === 'write' || section === 'remind') return true;
  // There are none to press on a phone.
  if (section === 'keys') return KIND === 'desk' || !isNarrow();
  if (section === 'team' || section === 'ai') return world.library.owner;
  // Which spaces there are is not known yet when a page is opened by its address.
  return section === 'data' ? allows(world, 'write', 'all') || world.sync.spaces.some(({ id }) => allows(world, 'write', id)) : allows(world, 'manage', 'all');
}
export const scopesFor = (world: World) => SCOPES.map((scope) => ({ ...scope, sections: scope.sections.filter(([id]) => opensTo(world, id)) })).filter(({ sections }) => sections.length);
export const SECTION_NAMES = Object.fromEntries(SCOPES.flatMap(({ sections }) => sections.map(([id, name]) => [id, name]))) as Record<Section, string>;
const ICONS = Object.fromEntries(SCOPES.flatMap(({ sections }) => sections.map(([id, , icon]) => [id, icon]))) as Record<Section, IconName>;

/** `row`: what it stands in, which can have another name. */
export interface Found { section: Section; name: string; row: string; icon: IconName }

/** What can be set, with the other words somebody may look for it by, and the row it is in where that is not its own. */
const ROWS: [Section, string, string, string?][] = [
  ['account', t('Avatar'), 'avatar face picture touxiang 头像 照片'],
  ['account', t('Name'), 'name profile mingzi 名字 昵称'],
  ['account', t('Email'), 'email name account youxiang zhanghao 邮箱 账号'],
  ['account', t('Password'), 'password mima 密码 登录'],
  ['account', t('Passkey'), 'passkey password login miyao denglu 密码 登录'],
  ['account', t('Devices'), 'devices sign out session shebei tuichu 退出 登录 二维码'],
  ['look', t('Theme'), 'theme dark light mode zhuti shense qianse 深色 浅色 夜间'],
  ['look', t('Accent'), 'accent color colour yanse qiangdiaose 颜色'],
  ['look', t('Tab badge'), 'tab badge favicon icon browser biaoqian jiaobiao tubiao 标签 图标 タブ'],
  ['look', t('Interface size'), 'size scale zoom zihao daxiao 大小 缩放'],
  ['look', t('Interface language'), 'language interface english chinese japanese yuyan 英文 中文 日文 日本語 双语 言語'],
  ['look', t('Date format'), 'date format day month year iso riqi geshi 日期 年月日'],
  ['look', t('Open at start'), 'start open home qidong shouye 首页 主页'],
  ['look', t('Help buttons'), 'help question mark docs manual bangzhu shuoming 问号 说明 文档 手册'],
  ['look', t('Sidebar'), 'sidebar hide hidden show customize restore cebianlan yincang huifu 侧边栏 隐藏 恢复 自定义'],
  ['look', t('Top bar'), 'top bar buttons toolbar more hide hidden show customize dinglan anniu gengduo yincang 工具栏 按钮 更多 隐藏 自定义'],
  ['look', t('Insert menu'), 'insert slash menu hide hidden show customize charu caidan yincang 菜单 隐藏 恢复 自定义'],
  ['look', t('Post list'), 'list density compact cover excerpt tags liebiao midu jincou fengmian 密度 紧凑 封面 摘要'],
  ['write', t('Writing font'), 'font face serif kai mono ziti 宋体 楷体'],
  ['write', t('Font size'), 'font size text zihao 大小'],
  ['write', t('Line height'), 'line height leading hangju 行高'],
  ['write', t('Line width'), 'line width measure hangkuan 版心'],
  ['write', t('First-line indent'), 'indent paragraph suojin 段落'],
  ['write', t('Chinese–Latin spacing'), 'space pangu cjk latin jianju 盘古之白 空格'],
  ['write', t('Focus mode'), 'focus zhuanzhu sentence paragraph typewriter scroll center daziji gundong 句子 段落 打字机 居中'],
  ['write', t('Markdown mode'), 'markdown typora signs syntax source pure moshi yufa chuncui 语法 符号 纯粹'],
  ['write', t('Floating tools'), 'formatting bar toolbar bubble plus insert handle drag fudong gongjulan 工具栏 格式 加号 拖动', t('Show@list')],
  ['write', t('Word count'), 'word count characters zishu 字符', t('Show@list')],
  ['write', t('Agent changes'), 'agent changes diff review marked highlight gaidong biaoji duibi 智能体 修改 标记 对比', t('Show@list')],
  ['write', t('Writing status'), 'status stage draft idea revising ready zhuangtai jindu 状态 进度 草稿'],
  ['write', t('Spell check'), 'spell check pinxie 语法', t('Typing aids')],
  ['write', t('Smart punctuation'), 'smart punctuation quotes dash biaodian yinhao 引号 破折号', t('Typing aids')],
  ['write', t('Full-width signs'), 'full width half fullwidth markdown quanjiao banjiao 全角 半角 删除线 高亮', t('Typing aids')],
  ['write', t('Language'), 'language writing yuyan xiezuo 语言'],
  ['write', t('Translations'), 'translation bilingual fanyi 双语 翻译'],
  ['write', t('Offline mode'), 'offline airplane network cache download lixian duanwang wuwang 离线 断网 没网 无网 飞行模式 缓存'],
  ['write', t('Author'), 'author byline default zuozhe 署名 默认'],
  ['keys', t('Shortcuts'), 'shortcuts keyboard hotkey keys kuaijiejian jianpan anjian 键盘 热键 按键'],
  // The one that opens their list is called as all of them are.
  ...PARTS.flatMap(({ list }) => list).filter(({ label, of }) => of.some(isOwn) && label !== t('Shortcuts')).map(({ label, words = '' }): [Section, string, string] => ['keys', label, words]),
  ['remind', t('Reminders'), 'reminder notification notify push browser bark webhook slack discord feishu lark tixing tongzhi tuisong liulanqi 通知 推送 浏览器 飞书', t('Drafts due')],
  ['remind', t('Drafts due'), 'draft deferred due date reminder caogao daoqi gezhi 到期 搁置'],
  ['remind', t('New comments'), 'comment reply reminder pizhu huifu 批注 回复'],
  ['remind', t('Requests to join'), 'share access request join reminder fenxiang jiaru shenqing 分享 加入 申请'],
  ['remind', t('Agent requests'), 'agent approval request reminder qingqiu pizhun 批准 同意'],
  ['site', t('Name@site'), 'site name title mingcheng 名称 名字'],
  ['site', t('Icon'), 'logo icon mark tubiao 标志'],
  ['site', t('Colour'), 'accent color colour yanse 颜色 强调色'],
  ['site', t('Post address'), 'address url link domain time zone wangzhi yuming shiqu duijie 网址 域名 时区 对接'],
  ['site', t('Also public on Inkstone'), 'read reader public private copy feed rss gongkai yuedu 公开 阅读页 关闭 订阅'],
  ['site', t('Markdown for agents'), 'markdown agent ai llms.txt llm claude chatgpt crawler zhinengti 智能体 爬虫'],
  ['site', t('Draft preview'), 'draft preview yulan 预览'],
  ['site', t('Deploy after publishing'), 'deploy hook webhook build bushu gouzi 部署'],
  ['site', t('Share images'), 'og ogis share card cover fenxiang fengmian 分享 封面 卡片'],
  ['site', t('Fields'), 'custom fields metadata front matter rating ziduan zidingyi 自定义 元数据 属性'],
  ['site', t('Comments'), 'comments replies pinglun'],
  ['site', 'Apple Music', 'music songs yinyue 音乐'],
  ['site', t('AI credits'), 'ai credit credits model 署名 致谢'],
  ['site', t('Authors'), 'author byline writer name avatar zuozhe 署名 头像'],
  ['site', t('Repository or Ghost'), 'repository ghost cms admin api github git hugo hexo astro cangku 仓库'],
  ['site', t('Access key@site'), 'token key secret api miyao 密钥'],
  ['site', t('Notifications'), 'notifications webhook event slack discord feishu lark tongzhi 通知 飞书'],
  ['site', t('Drawn by the site'), 'blocks look own style kuai yangshi huafa 模块 样式'],
  ['blocks', t('Blocks'), 'block component shortcode syntax template css kuai zidingyi yufa mokuai 语法 组件 模板 自定义'],
  ['ai', t('AI service'), 'ai model openai gpt chatgpt claude anthropic gemini google deepseek openrouter ollama api base url llm fanyi moxing jiekou 翻译 接口 大模型 人工智能'],
  ['ai', 'API Token', 'ai key secret api miyao 密钥 密匙'],
  ['ai', t('Model'), 'ai model llm moxing 大模型'],
  ['speech', t('Speech service'), 'speech tts voice gemini openai key token api base url langdu yuyin miyao 语音 朗读 密钥 接口'],
  ['speech', t('Voice'), 'voice speaker shengyin yinse 音色'],
  ['speech', t('Reading style'), 'prompt style tone pace langdu fengge yuqi tishici 提示词 语气 语速'],
  ['speech', t('Pronunciation'), 'pronunciation words fayin duyin 读音'],
  ['speech', t('What is read'), 'title captions footnotes tables code fanwei'],
  ['speech', t('Generate on publishing'), 'automatic publish zidong shengcheng'],
  ['speech', t('Player'), 'player audio bofangqi 音频'],
  ['speech', t('Monthly limit'), 'cost price money usage limit feiyong yongliang 费用 花费'],
  ['team', t('Members'), 'invite people member team share collaborate yaoqing chengyuan xiezuo 邀请 成员 协作 多人 加人'],
  ['team', 'Agent', 'agent mcp claude chatgpt permission quanxian 权限'],
  ['team', t('MCP address'), 'mcp connect api lianjie 连接'],
  ['data', t('Storage'), 'storage bucket s3 r2 minio disk files media cunchu tong 存储桶 图床 硬盘'],
  ['data', 'Unsplash', 'unsplash access key api token pictures photos search tupian sousuo miyao 图片 搜图 密钥', 'Access Key'],
  ['data', t('Free up space'), 'compress pictures unused clean space yasuo qingli shifang kongjian 压缩 清理 瘦身 空间'],
  ['data', t('Space used'), 'space usage large size posts zhanyong daxiao 占用 大小 空间'],
  ['data', t('Backups'), 'backup copies restore beifen 副本 恢复'],
  ['data', t('Cloud drive'), 'dropbox onedrive google drive webdav nextcloud jianguoyun backup yunpan beifen 云盘 网盘 坚果云 备份'],
  ['data', t('Import'), 'import wordpress ghost markdown html daoru'],
  ['data', t('Export'), 'export backup download markdown zip daochu 下载'],
  ['data', t('Version'), 'update upgrade release banben gengxin shengji 更新 升级'],
  ['data', t('Log'), 'log debug error bug problem trace rizhi cuowu guzhang 日志 错误 故障 ログ'],
];

/** A phone has no room to choose what stands over a text, and only an icon of one's own has a badge. */
const fits = ({ sync, library }: World, name: string) => (name !== t('Version') || (!library.demo && library.owner)) && (name !== t('Requests to join') || library.owner) && (name !== t('Top bar') || !isNarrow()) && (name !== t('Tab badge') || Boolean(sync.settings.logo));

export function findSettings(world: World, query: string): Found[] {
  const words = plain(query).trim();
  if (!words) return [];
  return ROWS.filter(([section, name, more]) => opensTo(world, section) && fits(world, name) && plain(`${name} ${SECTION_NAMES[section]} ${more}`).includes(words))
    .map(([section, name, , row = name]) => ({ section, name, row, icon: ICONS[section] }));
}

/** Opens the page a setting is on and points at it for a moment. */
export function openSetting({ section, row: name }: Pick<Found, 'section' | 'row'>): void {
  go(to.settings(section));
  const until = Date.now() + 5000;
  let opened = false;
  window.setTimeout(function point(): void {
    const row = document.querySelector(`.sets [data-name=${CSS.escape(name)}]`);
    if (!row?.checkVisibility()) {
      // It may be among those that a row of its own opens, or wait for the answer to what stands over it.
      const over = !row && !opened && [...document.querySelectorAll<HTMLElement>('.sets [data-holds][aria-expanded="false"]')].find(({ dataset }) => dataset.holds!.split('\n').includes(name));
      if (over) { over.click(); opened = true; }
      if (Date.now() < until) window.setTimeout(point, over ? 250 : 60);
      return;
    }
    row.scrollIntoView({ block: 'center' });
    row.removeAttribute('data-found');
    void (row as HTMLElement).offsetWidth;
    row.setAttribute('data-found', '');
  }, 60);
}
