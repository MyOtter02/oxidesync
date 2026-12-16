"use client";

import { isGifMessage } from "@/lib/chatMedia";

interface ChatMessageBodyProps {
  message: string;
  className?: string;
  gifClassName?: string;
}

export function ChatMessageBody({
  message,
  className,
  gifClassName,
}: ChatMessageBodyProps) {
  if (isGifMessage(message)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={message.trim()}
        alt="GIF"
        loading="lazy"
        className={
          gifClassName ??
          "mt-1 max-h-40 max-w-full rounded-lg object-contain"
        }
      />
    );
  }

  return <p className={className ?? "mt-0.5 text-gray-300"}>{message}</p>;
}
