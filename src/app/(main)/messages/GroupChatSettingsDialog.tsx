"use client";

import LoadingButton from "@/components/LoadingButton";
import UserAvatar from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/use-toast";
import useDebounce from "@/hooks/useDebounce";
import kyInstance from "@/lib/ky";
import { useUploadThing } from "@/lib/uploadthing";
import { useQuery } from "@tanstack/react-query";
import {
  Check,
  Loader2,
  Settings2,
  UserPlus,
  UserRoundX,
  X,
} from "lucide-react";
import { ChangeEvent, useEffect, useState } from "react";
import { Channel, type UserResponse } from "stream-chat";

interface GroupChatSettingsDialogProps {
  channel: Channel;
  currentUserId: string;
}

export default function GroupChatSettingsDialog({
  channel,
  currentUserId,
}: GroupChatSettingsDialogProps) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const channelData = channel.data as unknown as
    | { name?: string; image?: string }
    | undefined;
  const channelName = channelData?.name ?? "";
  const channelImage = channelData?.image ?? "";
  const [name, setName] = useState(channelName);
  const [image, setImage] = useState(channelImage);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [selectedUsers, setSelectedUsers] = useState<UserResponse[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const debouncedSearch = useDebounce(searchInput);
  const { startUpload, isUploading } = useUploadThing("groupAvatar");

  useEffect(() => {
    if (!open) return;
    setName(channelName);
    setImage(channelImage);
    setImageFile(null);
    setImagePreview("");
    setSelectedUsers([]);
  }, [channelName, channelImage, open]);

  const { data, isFetching, isError } = useQuery({
    queryKey: ["new-chat-users", "group", channel.cid, debouncedSearch],
    queryFn: () =>
      kyInstance
        .get("/api/messages/users", {
          searchParams: { q: debouncedSearch },
        })
        .json<{ users: UserResponse[] }>(),
    enabled: open,
  });

  const members = Object.values(channel.state.members ?? {})
    .flatMap((member) => {
      const memberId = member.user_id ?? member.user?.id;
      if (!memberId || !member.user) return [];
      return [{ id: memberId, user: member.user }];
    })
    .sort((a, b) =>
      (a.user.name ?? a.user.username ?? "").localeCompare(
        b.user.name ?? b.user.username ?? "",
      ),
    );
  const memberIds = new Set(members.map((member) => member.id));
  const isBusy = isSaving || isUploading;
  const addableUsers = (data?.users ?? []).filter(
    (user) => !memberIds.has(user.id),
  );

  async function submitAction(
    action: "update" | "addMembers" | "removeMember",
    values: Record<string, unknown>,
    successMessage: string,
  ) {
    setIsSaving(true);
    try {
      await kyInstance
        .post("/api/messages/group", {
          json: { channelId: channel.id, action, ...values },
        })
        .json();

      if (action === "update") {
        await channel.updatePartial({
          set: {
            name: values.name as string,
            image: values.image as string | null,
            is_group_chat: true,
          } as any,
        });
      } else if (action === "addMembers") {
        await channel.addMembers(values.userIds as string[]);
      } else {
        await channel.removeMembers([values.memberId as string]);
      }

      await channel.query({
        state: true,
        watch: false,
        members: { limit: 100 },
        messages: { limit: 1 },
      });
      toast({ description: successMessage });
      return true;
    } catch (error) {
      console.error("Failed to update group chat", error);
      toast({
        variant: "destructive",
        description: "Could not update the group chat. Please try again.",
      });
      return false;
    } finally {
      setIsSaving(false);
    }
  }

  async function saveGroupDetails() {
    let uploadedImage = image || null;
    if (imageFile) {
      try {
        const uploadedFiles = await startUpload([imageFile]);
        uploadedImage = uploadedFiles?.[0]?.url ?? null;
        if (!uploadedImage) throw new Error("Group image upload failed");
      } catch (error) {
        console.error("Failed to upload group image", error);
        toast({
          variant: "destructive",
          description: "Could not upload the group image. Please try again.",
        });
        return;
      }
    }

    const saved = await submitAction(
      "update",
      { name, image: uploadedImage },
      "Group details updated.",
    );
    if (saved) {
      setImage(uploadedImage ?? "");
      setImageFile(null);
      setImagePreview("");
    }
  }

  function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    const reader = new FileReader();
    reader.onload = () => setImagePreview(reader.result as string);
    reader.readAsDataURL(file);
  }

  function toggleSelectedUser(user: UserResponse) {
    setSelectedUsers((selected) =>
      selected.some((item) => item.id === user.id)
        ? selected.filter((item) => item.id !== user.id)
        : [...selected, user],
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          title="Group settings"
          aria-label="Group settings"
        >
          <Settings2 className="size-5" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Group settings</DialogTitle>
        </DialogHeader>

        <section className="space-y-3">
          <h3 className="font-semibold">Group details</h3>
          <div className="flex items-center gap-4">
            <UserAvatar avatarUrl={imagePreview || image || null} size={64} />
            <Input
              type="file"
              accept="image/*"
              onChange={handleImageChange}
              disabled={isBusy}
              aria-label="Choose group avatar"
            />
          </div>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            placeholder="Group name"
            aria-label="Group name"
            disabled={isBusy}
          />
          <LoadingButton
            loading={isBusy}
            disabled={!name.trim()}
            onClick={saveGroupDetails}
          >
            Save details
          </LoadingButton>
        </section>

        <section className="space-y-3 border-t pt-4">
          <h3 className="font-semibold">Members ({members.length})</h3>
          <div className="max-h-48 space-y-2 overflow-y-auto">
            {members.map(({ id, user }) => (
              <div key={id} className="flex items-center gap-3">
                <UserAvatar avatarUrl={user.image} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {user.name ?? user.username ?? id}
                  </p>
                  {user.username && (
                    <p className="truncate text-sm text-muted-foreground">
                      @{user.username}
                    </p>
                  )}
                </div>
                {id !== currentUserId && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={isBusy}
                    onClick={() => {
                      if (
                        !window.confirm(
                          `Remove ${user.name ?? user.username} from this group?`,
                        )
                      )
                        return;
                      void submitAction(
                        "removeMember",
                        { memberId: id },
                        "Member removed.",
                      );
                    }}
                    title="Remove member"
                  >
                    <UserRoundX className="size-4" />
                    <span className="sr-only">Remove member</span>
                  </Button>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-3 border-t pt-4">
          <h3 className="flex items-center gap-2 font-semibold">
            <UserPlus className="size-4" /> Add members
          </h3>
          <Input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search users..."
            aria-label="Search users to add"
            disabled={isBusy}
          />
          {!!selectedUsers.length && (
            <div className="flex flex-wrap gap-2">
              {selectedUsers.map((user) => (
                <button
                  key={user.id}
                  type="button"
                  className="flex items-center gap-1 rounded-full border px-2 py-1 text-sm hover:bg-muted"
                  onClick={() => toggleSelectedUser(user)}
                  disabled={isBusy}
                >
                  {user.name ?? user.username}
                  <X className="size-3.5 text-muted-foreground" />
                </button>
              ))}
            </div>
          )}
          <div className="max-h-48 overflow-y-auto">
            {addableUsers.map((user) => {
              const selected = selectedUsers.some(
                (item) => item.id === user.id,
              );
              return (
                <button
                  key={user.id}
                  type="button"
                  className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left hover:bg-muted"
                  onClick={() => toggleSelectedUser(user)}
                  disabled={isBusy}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <UserAvatar avatarUrl={user.image} size={36} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {user.name ?? user.username}
                      </span>
                      <span className="block truncate text-sm text-muted-foreground">
                        @{user.username}
                      </span>
                    </span>
                  </span>
                  {selected && <Check className="size-5 text-green-500" />}
                </button>
              );
            })}
            {isFetching && <Loader2 className="mx-auto my-3 animate-spin" />}
            {isError && (
              <p className="py-2 text-center text-sm text-destructive">
                Could not load users.
              </p>
            )}
            {!isFetching && !isError && data && !addableUsers.length && (
              <p className="py-2 text-center text-sm text-muted-foreground">
                No users found.
              </p>
            )}
          </div>
          <DialogFooter>
            <LoadingButton
              loading={isBusy}
              disabled={!selectedUsers.length}
              onClick={async () => {
                const added = await submitAction(
                  "addMembers",
                  { userIds: selectedUsers.map((user) => user.id) },
                  "Members added.",
                );
                if (added) setSelectedUsers([]);
              }}
            >
              Add selected members
            </LoadingButton>
          </DialogFooter>
        </section>
      </DialogContent>
    </Dialog>
  );
}
