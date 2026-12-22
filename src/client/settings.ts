// Where each setting is, for the list beside them and for finding one by name.

import { t } from '../shared/words.ts';
import type { IconName } from './icons.tsx';
import { allows, type World } from './library.tsx';
import { go, to, type Section } from './route.ts';

/** Whose each setting is: this person's, the site's, or somebody else's way in. */
export const SCOPES: { name: string; sections: [Section, string, IconName][] }[] = [
  { name: t('You'), sections: [['look', t('Appearance'), 'brush'], ['account', t('Sign-in'), 'key']] },
  { name: t('Site'), sections: [['site', t('General'), 'home'], ['authors', t('Authors'), 'user'], ['people', t('People'), 'people'], ['blocks', t('Blocks'), 'block'], ['sites', t('Connection'), 'link']] },
  { name: t('Data'), sections: [['agents', 'MCP', 'bot'], ['storage', t('Storage'), 'disk'], ['transfer', t('Import and export'), 'swap']] },
];
/** The pages somebody may use: their own always, the library's with what it takes, and who gets in only as its owner. */
export function opensTo(world: World, section: Section): boolean {
  if (section === 'look' || section === 'account') return true;
  if (section === 'people' || section === 'agents') return world.library.owner;
  return allows(world, section === 'transfer' ? 'write' : 'manage', section !== 'transfer');
}
export const scopesFor = (world: World) => SCOPES.map((scope) => ({ ...scope, sections: scope.sections.filter(([id]) => opensTo(world, id)) })).filter(({ sections }) => sections.length);
export const SECTION_NAMES = Object.fromEntries(SCOPES.flatMap(({ sections }) => sections.map(([id, name]) => [id, name]))) as Record<Section, string>;
const ICONS = Object.fromEntries(SCOPES.flatMap(({ sections }) => sections.map(([id, , icon]) => [id, icon]))) as Record<Section, IconName>;

export interface Found { section: Section; name: string; icon: IconName }

/** The rows, with the other words somebody may look for them by. */
const ROWS: [Section, string, string][] = [
  ['look', t('Theme'), 'theme dark light mode zhuti shense qianse 深色 浅色 夜间'],
  ['look', t('Interface language'), 'language interface english chinese yuyan 英文 中文 双语'],
  ['look', t('Accent'), 'accent color colour yanse qiangdiaose 颜色'],
  ['look', t('Shortcuts'), 'shortcuts keyboard keys kuaijiejian 键盘'],
  ['look', t('Writing font'), 'font face serif kai mono ziti 宋体 楷体'],
  ['account', t('Email'), 'email name account youxiang zhanghao 邮箱 账号 名字'],
  ['account', t('Password'), 'password mima 密码 登录'],
  ['account', t('Passkey'), 'passkey password login miyao denglu 密码 登录'],
  ['account', t('Devices'), 'devices sign out session shebei tuichu 退出 登录'],
  ['site', 'Logo', 'logo icon mark tubiao 图标 标志'],
  ['site', t('Name@site'), 'site name title mingcheng 名称 名字'],
  ['sites', t('Post address'), 'address url link domain wangzhi yuming duijie 网址 域名 对接'],
  ['sites', t('Draft page'), 'draft preview yulan 预览'],
  ['sites', t('Share images'), 'og ogis share card cover fenxiang fengmian 分享 封面 卡片'],
  ['sites', t('Deploy hook'), 'deploy hook webhook build bushu gouzi 部署'],
  ['sites', t('Site key'), 'token key secret api miyao 密钥'],
  ['sites', t('Drawn by the site'), 'blocks look own style kuai yangshi huafa 模块 样式'],
  ['authors', t('Authors'), 'author byline writer name avatar zuozhe 署名 头像'],
  ['people', t('Invite'), 'invite people member team share collaborate yaoqing chengyuan xiezuo 邀请 成员 协作 多人 加人'],
  ['site', t('Writing language'), 'language writing yuyan xiezuo'],
  ['site', t('Translations'), 'translation bilingual fanyi 双语'],
  ['blocks', t('Blocks'), 'block component shortcode syntax template css kuai zidingyi yufa mokuai 语法 组件 模板 自定义'],
  ['blocks', t('Import a block'), 'block import kuai daoru'],
  ['site', 'Apple Music', 'music songs yinyue 音乐'],
  ['site', t('AI credits'), 'ai credit credits model 署名 致谢'],
  ['site', t('Comments'), 'comments replies pinglun'],
  ['agents', 'MCP', 'agent mcp claude chatgpt key api connect permission lianjie quanxian 密钥 连接 权限'],
  ['storage', t('New files go to'), 'storage bucket s3 r2 minio disk files media cunchu tong 存储桶 图床 硬盘'],
  ['transfer', t('Import'), 'import wordpress ghost markdown html daoru'],
  ['transfer', t('Export'), 'export backup download markdown zip daochu beifen 备份 下载'],
];

export function findSettings(world: World, query: string): Found[] {
  const words = query.trim().toLowerCase();
  if (!words) return [];
  return ROWS.filter(([section, name, more]) => opensTo(world, section) && `${name} ${SECTION_NAMES[section]} ${more}`.toLowerCase().includes(words))
    .map(([section, name]) => ({ section, name, icon: ICONS[section] }));
}

/** Opens the page a setting is on and points at it for a moment. */
export function openSetting({ section, name }: Found): void {
  go(to.settings(section));
  window.setTimeout(() => {
    const row = document.querySelector(`.sets [data-name=${CSS.escape(name)}]`);
    if (!row) return;
    row.scrollIntoView({ block: 'center' });
    row.removeAttribute('data-found');
    void (row as HTMLElement).offsetWidth;
    row.setAttribute('data-found', '');
  }, 60);
}
