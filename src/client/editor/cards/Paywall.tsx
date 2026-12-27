import type { NodeViewProps } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import * as React from 'react';

import { NEW_POST, PAYWALLS } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { PaywallNode } from '#text/paywall.ts';
import { Icon } from '#ui/icons.tsx';
import { usePost, useWorld } from '../../library.tsx';
import { LEVEL_NAMES } from '../../names.ts';
import { openPost } from '../../route.ts';
import { Menu, Pop } from '../../ui/ui.tsx';
import { useCard } from './parts.tsx';

/** Who reads on is said once, for all its languages, so it is kept with the post and not in the text. */
function PaywallView(props: NodeViewProps) {
  const { selected } = props;
  const { live, select } = useCard(props);
  const { sync } = useWorld();
  // A version of a text is looked at on the page of its post.
  const [own, open] = [usePost(String(props.extension.options.post)), usePost(openPost() ?? '')];
  const post = own ?? open;
  const level = post?.paywall ?? NEW_POST.paywall;
  return (
    <NodeViewWrapper className="ed-block ed-paywall" contentEditable={false} data-selected={selected ? '' : undefined} onClick={(event: React.MouseEvent) => { if (event.target === event.currentTarget) select(); }}>
      {live && post ? (
        <Pop
          label={t('Who can read on')}
          placement="bottom"
          button={(more) => <button {...more} type="button" onMouseDown={(event) => event.preventDefault()}><Icon name="lock" />{LEVEL_NAMES[level]}</button>}
        >
          {(close) => <Menu onDone={close} items={PAYWALLS.map((id) => ({ id, label: LEVEL_NAMES[id], checked: id === level, run: () => sync.update('post', post.id, { paywall: id }) }))} />}
        </Pop>
      ) : <span><Icon name="lock" />{LEVEL_NAMES[level]}</span>}
    </NodeViewWrapper>
  );
}

export const Paywall = PaywallNode.extend<{ /** Whose text it is in. */ post: string }>({
  addOptions: () => ({ post: '' }),
  addNodeView: () => ReactNodeViewRenderer(PaywallView),
});
