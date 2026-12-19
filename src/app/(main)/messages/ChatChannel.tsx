"use client";

import EmojiPicker from "@/components/EmojiPicker";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Menu } from "lucide-react";
import {
  Channel,
  ChannelHeader,
  ChannelHeaderProps,
  MessageInput,
  MessageList,
  Thread,
  TypingIndicator,
  Window,
  useMessageComposer,
  useChatContext,
} from "stream-chat-react";
import { useSession } from "../SessionProvider";
import GroupChatSettingsDialog from "./GroupChatSettingsDialog";

// Wrapper bridges shared EmojiPicker → stream's textComposer API
function StreamEmojiPicker() {
  const { textComposer } = useMessageComposer();
  return (
    <EmojiPicker
      onEmojiSelect={(emoji) => textComposer.insertText({ text: emoji })}
      // Match stream's own emoji button style class so it sits in the toolbar correctly
      buttonClassName="str-chat__emoji-picker-button"
    />
  );
}

interface ChatChannelProps {
  open: boolean;
  openSidebar: () => void;
}

export default function ChatChannel({ open, openSidebar }: ChatChannelProps) {
  return (
    <div className={cn("min-w-0 flex-1 md:block", !open && "hidden")}>
      <Channel
        EmojiPicker={StreamEmojiPicker}
        TypingIndicator={TypingIndicator}
        reactionOptions={[
          { Component: () => <>👍</>, type: "like", name: "Like" },
          { Component: () => <>❤️</>, type: "love", name: "Love" },
          { Component: () => <>😂</>, type: "haha", name: "Haha" },
          { Component: () => <>😮</>, type: "wow", name: "Wow" },
          { Component: () => <>😢</>, type: "sad", name: "Sad" },
          { Component: () => <>🔥</>, type: "fire", name: "Fire" },
        ]}
      >
        <Window>
          <CustomChannelHeader openSidebar={openSidebar} />
          <MessageList />
          <MessageInput audioRecordingEnabled />
        </Window>
        <Thread />
      </Channel>
    </div>
  );
}

interface CustomChannelHeaderProps extends ChannelHeaderProps {
  openSidebar: () => void;
}

function CustomChannelHeader({
  openSidebar,
  ...props
}: CustomChannelHeaderProps) {
  const { channel } = useChatContext();
  const { user } = useSession();
  const channelData = channel?.data as unknown as
    | { is_group_chat?: boolean; name?: string }
    | undefined;
  const isGroupChat =
    !!channel &&
    (channelData?.is_group_chat === true ||
      !!channelData?.name ||
      Object.keys(channel.state.members ?? {}).length > 2);

  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="h-full p-2 md:hidden">
        <Button size="icon" variant="ghost" onClick={openSidebar}>
          <Menu className="size-5" />
        </Button>
      </div>
      <ChannelHeader {...props} />
      {isGroupChat && channel && (
        <GroupChatSettingsDialog
          key={channel.cid}
          channel={channel}
          currentUserId={user.id}
        />
      )}
    </div>
  );
}
