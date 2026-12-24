import type { ReactNode } from 'react';
import Avatar from './Avatar';
import PrivateFooter from './PrivateFooter';

type Props = {
  author?: string;
  bot?: boolean;
  time?: string;
  replyTo?: string;
  replyText?: string;
  ephemeral?: boolean;
  edited?: boolean;
  children?: ReactNode;
};

export default function Message({ author = 'Helper', bot = author === 'Helper', time = '14:32', replyTo, replyText, ephemeral = false, edited = false, children }: Props) {
  return (
    <div className={`relative flex gap-3 px-4 py-1 ${ephemeral ? 'veiled-private' : ''}`}>
      <span className={replyTo ? 'mt-[26px]' : 'mt-0.5'}>
        <Avatar name={author} />
      </span>
      <div className="min-w-0 flex-1">
        {replyTo && (
          <p className="veiled-reply relative mb-1 flex h-[18px] items-center gap-1.5 text-sm leading-[18px]">
            <span aria-hidden="true" className="veiled-reply-line absolute -left-8 top-2 h-[15px] w-[29px] rounded-tl-md border-l-2 border-t-2" />
            <Avatar name={replyTo} small />
            <span className="font-medium">@{replyTo}</span>
            <span className="truncate opacity-80">{replyText}</span>
          </p>
        )}
        <p className="flex h-6 items-center gap-[7px]">
          <span className="truncate text-base font-medium">{author}</span>
          {bot && <span className="rounded bg-[#5865f2] px-[5px] py-[3px] text-[10px] font-semibold leading-none text-white">Bot</span>}
          <span className="veiled-muted text-xs">{time}</span>
        </p>
        <div className="flex flex-col gap-2 break-words">{children}</div>
        {edited && <span className="veiled-muted text-[10px]">(edited)</span>}
        {ephemeral && <PrivateFooter />}
      </div>
    </div>
  );
}
