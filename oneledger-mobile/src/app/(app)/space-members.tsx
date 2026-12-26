import { router } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, Share, View } from "react-native";

import { inviteMember, removeMember, revokeInvite, setMemberRole } from "@/api/mobile-api";
import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, Text, TextField } from "@/components/ds";
import { ActionProblem, type Problem } from "@/features/plan/ActionProblem";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import {
  canEditRow,
  canManageInvites,
  INVITE_ROLE_OPTIONS,
  inviteExpiryLabel,
  inviteOutcomeText,
  isPlausibleEmail,
  memberLabel,
  roleLabel,
  ROLE_OPTIONS,
  type InviteRole,
  type Member,
  type MemberRole,
  type PendingInvite,
} from "@/features/spaces/members";
import { getMemberNames, getMembers, getPendingInvites } from "@/features/spaces/members-queries";
import { kindLabel, type Space } from "@/features/spaces/spaces";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { formatDateTime } from "@/lib/kigali-time";
import { MIN_TOUCH_TARGET, radii, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

// Space & members for the Space you are viewing (web: Settings > Spaces &
// members). Reads are plain RLS reads; every write goes through the server
// (second factor required) and names this Space explicitly. The database
// decides who may do what: owners change roles and remove people, owners and
// admins invite. The controls follow that, so nothing is offered that the
// database would refuse.
export default function SpaceMembers() {
  const { active } = useActiveSpace();
  const t = useMessages().spaces.spaces.members;

  if (!active || active.kind === "personal") {
    return (
      <Screen>
        <ScreenHeader guideId="spaces-page" title={t.title} subtitle={t.personalSubtitle} />
        <EmptyState
          variant="setup"
          title={t.personalEmptyTitle}
          description={t.personalEmptyBody}
          action={<Button label={t.createSpace} onPress={() => router.push("/create-space")} />}
        />
      </Screen>
    );
  }
  return <SpaceMembersFor space={active} />;
}

async function loadAll(workspaceId: string) {
  const [members, names, invites] = await Promise.all([
    getMembers(workspaceId),
    getMemberNames(workspaceId),
    getPendingInvites(workspaceId).catch(() => [] as PendingInvite[]),
  ]);
  return { members, names, invites };
}

function SpaceMembersFor({ space: sp }: { space: Space }) {
  const load = useCallback(() => loadAll(sp.id), [sp.id]);
  const { data, loading, error, refresh } = useQuery(load);
  // Which row was pressed, so its answer shows there and not at the top of the page.
  const [problem, setProblem] = useState<(Problem & { rowId: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const { bearer, spaces: { members: t } } = useMessages().spaces;

  // Your role as the Space's own member list says it (the switcher's copy can be stale).
  const myRole = data?.members.find((m) => m.isSelf)?.role ?? sp.role;

  const act = useCallback(
    async (rowId: string, run: () => Promise<{ ok: boolean; message?: string; plan?: boolean }>) => {
      setBusy(true);
      setProblem(null);
      const result = await run();
      setBusy(false);
      if (!result.ok) setProblem({ rowId, message: result.message ? bearer(result.message) : t.actFailed, plan: result.plan });
      refresh();
      return result.ok;
    },
    [refresh, t, bearer],
  );

  return (
    <Screen>
      <ScreenHeader guideId="spaces-page" title={sp.name} subtitle={t.subtitle(kindLabel(sp.kind))} />

      {sp.kind === "household" ? <HowHouseholdsWork /> : null}

      {loading && !data ? (
        <Text variant="label" color="textMuted">
          {t.loading}
        </Text>
      ) : error && !data ? (
        <EmptyState
          title={error}
          action={<Button label={t.tryAgain} variant="secondary" onPress={refresh} />}
        />
      ) : data ? (
        <>
          {data.members.map((member) => (
            <MemberRow
              key={member.membershipId}
              member={member}
              label={memberLabel(member, data.names)}
              editable={canEditRow(myRole, member)}
              busy={busy}
              problem={problem?.rowId === member.membershipId ? problem : null}
              onRole={(role) => act(member.membershipId, () => setMemberRole(sp.id, member.membershipId, role))}
              onRemove={() => act(member.membershipId, () => removeMember(sp.id, member.membershipId))}
            />
          ))}

          {canManageInvites(myRole) ? (
            <>
              {data.invites.length > 0 ? (
                <View style={{ gap: space[2] }}>
                  <Text variant="bodyStrong">{t.pendingInvites}</Text>
                  {data.invites.map((invite) => (
                    <InviteRow
                      key={invite.id}
                      invite={invite}
                      busy={busy}
                      problem={problem?.rowId === invite.id ? problem : null}
                      onCancel={() => act(invite.id, () => revokeInvite(sp.id, invite.id))}
                    />
                  ))}
                </View>
              ) : null}
              <InviteForm spaceName={sp.name} workspaceId={sp.id} onSent={refresh} />
            </>
          ) : null}
          <Button label={t.createAnother} variant="secondary" fullWidth onPress={() => router.push("/create-space")} />
        </>
      ) : null}
    </Screen>
  );
}

function HowHouseholdsWork() {
  const [open, setOpen] = useState(false);
  const t = useMessages().spaces.spaces.members;
  return (
    <Card style={{ gap: space[2] }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{ minHeight: MIN_TOUCH_TARGET, justifyContent: "center" }}
      >
        <Text variant="bodyStrong">{t.howTitle}</Text>
      </Pressable>
      {open ? (
        <View style={{ gap: space[2] }}>
          <Text variant="label" color="textSecondary">
            {t.how1}
          </Text>
          <Text variant="label" color="textSecondary">
            {t.how2}
          </Text>
          <Text variant="label" color="textSecondary">
            {t.how3}
          </Text>
        </View>
      ) : null}
    </Card>
  );
}

function RoleChips<R extends string>({
  options,
  value,
  onPick,
  disabled,
}: {
  options: readonly { value: R; label: string }[];
  value: R | null;
  onPick(role: R): void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }} accessibilityRole="radiogroup">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled }}
            accessibilityLabel={o.label}
            disabled={disabled}
            onPress={() => onPick(o.value)}
            style={{
              minHeight: MIN_TOUCH_TARGET,
              justifyContent: "center",
              paddingHorizontal: space[3],
              borderRadius: radii.pill,
              borderWidth: 1,
              borderColor: selected ? colors.accent : colors.borderStrong,
              backgroundColor: selected ? colors.surface : colors.background,
              opacity: disabled ? 0.6 : 1,
            }}
          >
            <Text variant="label" color={selected ? "accent" : "textSecondary"}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function MemberRow({
  member,
  label,
  editable,
  busy,
  problem,
  onRole,
  onRemove,
}: {
  member: Member;
  label: string;
  editable: boolean;
  busy: boolean;
  problem: Problem | null;
  onRole(role: MemberRole): Promise<boolean>;
  onRemove(): Promise<boolean>;
}) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [confirmOwner, setConfirmOwner] = useState(false);
  const t = useMessages().spaces.spaces.members;

  return (
    <Card style={{ gap: space[2] }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[2] }}>
        <Text variant="bodyStrong">{label}</Text>
        <Badge variant="neutral">{roleLabel(member.role)}</Badge>
        {member.status === "invited" ? <Badge variant="neutral">{t.invited}</Badge> : null}
        {member.status === "suspended" ? <Badge variant="attention">{t.suspended}</Badge> : null}
      </View>
      <Text variant="caption" color="textMuted">
        {member.joinedAt ? t.joined(formatDateTime(member.joinedAt)) : t.notJoined}
      </Text>

      {editable ? (
        <>
          <RoleChips
            options={ROLE_OPTIONS}
            value={member.role}
            disabled={busy}
            onPick={(role) => {
              if (role === member.role) return;
              if (role === "owner") setConfirmOwner(true);
              else void onRole(role);
            }}
          />
          {confirmOwner ? (
            <View style={{ gap: space[2] }}>
              <Text variant="label" color="textSecondary">
                {t.makeOwnerQuestion(label)}
              </Text>
              <View style={{ flexDirection: "row", gap: space[2] }}>
                <Button
                  label={t.makeOwner}
                  disabled={busy}
                  onPress={async () => {
                    setConfirmOwner(false);
                    await onRole("owner");
                  }}
                />
                <Button label={t.cancel} variant="ghost" onPress={() => setConfirmOwner(false)} />
              </View>
            </View>
          ) : null}

          {!confirmRemove ? (
            <View style={{ flexDirection: "row" }}>
              <Button label={t.remove} variant="ghost" onPress={() => setConfirmRemove(true)} />
            </View>
          ) : (
            <View style={{ gap: space[2] }}>
              <Text variant="label" color="textSecondary">
                {t.removeQuestion(label)}
              </Text>
              <View style={{ flexDirection: "row", gap: space[2] }}>
                <Button
                  label={t.yesRemove}
                  disabled={busy}
                  onPress={async () => {
                    const ok = await onRemove();
                    if (!ok) setConfirmRemove(false);
                  }}
                />
                <Button label={t.cancel} variant="ghost" onPress={() => setConfirmRemove(false)} />
              </View>
            </View>
          )}
          <ActionProblem problem={problem} />
        </>
      ) : null}
    </Card>
  );
}

function InviteRow({
  invite,
  busy,
  problem,
  onCancel,
}: {
  invite: PendingInvite;
  busy: boolean;
  problem: Problem | null;
  onCancel(): Promise<boolean>;
}) {
  const [confirming, setConfirming] = useState(false);
  const t = useMessages().spaces.spaces.members;
  return (
    <Card style={{ gap: space[1] }}>
      <Text variant="bodyStrong">{invite.email}</Text>
      <Text variant="caption" color="textMuted">
        {`${roleLabel(invite.role)} · ${inviteExpiryLabel(invite, formatDateTime)}`}
      </Text>
      {!confirming ? (
        <View style={{ flexDirection: "row" }}>
          <Button label={t.cancelInvite} variant="ghost" onPress={() => setConfirming(true)} />
        </View>
      ) : (
        <View style={{ flexDirection: "row", gap: space[2] }}>
          <Button
            label={t.yesCancel}
            disabled={busy}
            onPress={async () => {
              const ok = await onCancel();
              if (!ok) setConfirming(false);
            }}
          />
          <Button label={t.keep} variant="ghost" onPress={() => setConfirming(false)} />
        </View>
      )}
      <ActionProblem problem={problem} />
    </Card>
  );
}

function InviteForm({
  spaceName,
  workspaceId,
  onSent,
}: {
  spaceName: string;
  workspaceId: string;
  onSent(): void;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InviteRole>("member");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState<Problem | null>(null);
  // The link exists only in this state: never stored, gone when dismissed.
  const [sent, setSent] = useState<{ email: string; emailSent: boolean; link: string | null } | null>(null);
  const { bearer, spaces: { members: t } } = useMessages().spaces;

  async function submit() {
    if (!isPlausibleEmail(email)) {
      setError(t.invalidEmail);
      return;
    }
    setSending(true);
    setError(null);
    setRefused(null);
    const result = await inviteMember(workspaceId, email.trim(), role);
    setSending(false);
    if (!result.ok) {
      setRefused({ message: bearer(result.message), plan: result.plan });
      return;
    }
    setSent({ email: email.trim(), emailSent: result.emailSent, link: result.link });
    setEmail("");
    onSent();
  }

  return (
    <Card style={{ gap: space[3] }}>
      <Text variant="bodyStrong">{t.inviteTitle}</Text>
      <TextField
        label={t.email}
        value={email}
        onChangeText={(t) => {
          setEmail(t);
          if (error) setError(null);
          if (refused) setRefused(null);
        }}
        placeholder={t.emailPlaceholder}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        error={error ?? undefined}
        editable={!sending}
      />
      <RoleChips<InviteRole> options={INVITE_ROLE_OPTIONS} value={role} onPick={setRole} disabled={sending} />
      <ActionProblem problem={refused} />
      <Button label={t.sendInvite} fullWidth loading={sending} onPress={submit} />

      {sent ? (
        <View style={{ gap: space[2] }} accessibilityLiveRegion="polite">
          <Text variant="label" color="textSecondary">
            {inviteOutcomeText(sent.email, sent.emailSent)}
          </Text>
          {sent.link ? (
            <Button
              label={t.shareLink}
              variant="secondary"
              onPress={() => Share.share({ message: t.shareMessage(spaceName, sent.link ?? "") })}
            />
          ) : null}
          <Button label={t.done} variant="ghost" onPress={() => setSent(null)} />
        </View>
      ) : null}
    </Card>
  );
}
