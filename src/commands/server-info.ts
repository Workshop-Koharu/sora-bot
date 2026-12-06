import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
  ActivityType,
  PresenceStatusData,
  ButtonStyle,
} from "discord.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { StorageManager } from "../database/storage.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";

export function buildServerSettingsPage(guildId: string, filter: string, page: number) {
  const data = StorageManager.getGuildData(guildId);
  const items: Array<{ category: string; name: string; status: string; id: string }> = [];

  items.push({
    category: "verification",
    name: "보안 인증 시스템",
    status: data.verification.enabled ? `활성 (${data.verification.methods.join(", ") || "없음"})` : "비활성",
    id: data.verification.channelId || "미지정",
  });
  items.push({
    category: "welcome",
    name: "가입 환영 안내",
    status: data.welcome.enabled ? "활성" : "비활성",
    id: data.welcome.channelId || "미지정",
  });
  items.push({
    category: "welcome",
    name: "퇴장 안내",
    status: data.goodbye.enabled ? "활성" : "비활성",
    id: data.goodbye.channelId || "미지정",
  });
  items.push({
    category: "tickets",
    name: "1:1 문의 티켓",
    status: data.tickets.enabled ? "활성" : "비활성",
    id: data.tickets.channelId || "미지정",
  });
  items.push({
    category: "security",
    name: "안티레이드 보호",
    status: data.antiRaid?.enabled ? "활성" : "비활성",
    id: `계정최소일:${data.antiRaid?.minAccountAgeDays ?? 7}일`,
  });
  items.push({
    category: "leveling",
    name: "레벨링 / XP",
    status: data.leveling?.enabled ? "활성" : "비활성",
    id: `보상:${data.leveling?.roleRewards?.length ?? 0}개`,
  });

  for (const r of data.autoRoles) {
    items.push({
      category: "autorole",
      name: `자동역할 (${r.roleName})`,
      status: `대상:${r.target}`,
      id: r.id,
    });
  }

  for (const m of data.autoMessages) {
    items.push({
      category: "automessage",
      name: `자동메시지 (${m.intervalMinutes}분)`,
      status: m.enabled ? "활성" : "중지됨",
      id: m.id,
    });
  }

  const logEntries = Object.entries(data.logging?.channels || {}).filter(([, chId]) => Boolean(chId));
  for (const [ev, chId] of logEntries) {
    items.push({
      category: "logging",
      name: `로그 채널 (${ev})`,
      status: data.logging?.enabled ? "활성" : "비활성",
      id: String(chId),
    });
  }

  const filtered = filter === "all" ? items : items.filter((i) => i.category === filter);
  const perPage = 6;
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const slice = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  const listText =
    slice.length > 0
      ? slice.map((i, idx) => `${(safePage - 1) * perPage + idx + 1}. **${i.name}** — \`${i.status}\` (ID: \`${i.id}\`)`).join("\n")
      : "해당 조건에 등록된 설정 항목이 없습니다.";

  return ComponentsV2Builder.container(
    [
      ComponentsV2Builder.text(
        `# ${EMOJI_STRINGS.SETTINGS} 서버 설정 목록\n• **필터:** \`${filter}\` | **페이지:** ${safePage} / ${totalPages} (총 ${filtered.length}건)\n\n${listText}`
      ),
      ComponentsV2Builder.separator(true, 1),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.stringSelect(
          "srvcfg_filter_select",
          [
            { label: "전체 보기", value: "all", default: filter === "all" },
            { label: "인증/보안", value: "verification", default: filter === "verification" },
            { label: "입장/퇴장 안내", value: "welcome", default: filter === "welcome" },
            { label: "티켓/레벨링/안티레이드", value: "tickets", default: filter === "tickets" },
            { label: "자동역할", value: "autorole", default: filter === "autorole" },
            { label: "자동메시지", value: "automessage", default: filter === "automessage" },
            { label: "로그 채널", value: "logging", default: filter === "logging" },
          ],
          "조건 필터 선택"
        )
      ),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.emojiButton("PREV", `srvcfg_page_${filter}_${Math.max(1, safePage - 1)}`, {
          disabled: safePage <= 1,
        }),
        ComponentsV2Builder.emojiButton("NEXT", `srvcfg_page_${filter}_${Math.min(totalPages, safePage + 1)}`, {
          disabled: safePage >= totalPages,
        }),
        ComponentsV2Builder.emojiButton("RELOAD", `srvcfg_page_${filter}_${safePage}`)
      ),
    ],
    0x5865f2
  );
}

export const serverInfoCommands = [
  // 1. /서버정보 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("서버정보")
      .setDescription("서버의 ID, 생성 시각, 상태 및 연결된 모든 설정을 조회합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진(관리자) 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const guild = interaction.guild;
      const data = StorageManager.getGuildData(guild.id);
      const owner = await guild.fetchOwner().catch(() => null);
      const createdUnix = Math.floor(guild.createdTimestamp / 1000);
      const nowUnix = Math.floor(Date.now() / 1000);

      const canManageGuild = interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild);
      const verificationSummary = canManageGuild
        ? `${data.verification.enabled ? "활성" : "비활성"} (${data.verification.methods.join(", ") || "미설정"})`
        : "권한 없음 (비공개)";
      const logCount = Object.values(data.logging?.channels || {}).filter(Boolean).length;

      StorageManager.recordOperation(guild.id, "server_info_view", interaction.user.id, "서버 정보 조회");

      const headerText =
        `# ${EMOJI_STRINGS.KCS} ${guild.name} 서버 종합 정보\n` +
        `• **서버 ID:** \`${guild.id}\` | **유형:** Discord Guild\n` +
        `• **생성 시각:** <t:${createdUnix}:F> (<t:${createdUnix}:R>)\n` +
        `• **현재 상태:** 정상 가동 (보안 레벨 ${guild.verificationLevel})\n` +
        `• **소유자:** ${owner ? `<@${owner.id}>` : "비공개"} | **멤버:** ${guild.memberCount.toLocaleString()}명\n` +
        `• **부스트:** ${guild.premiumSubscriptionCount || 0}개 (Tier ${guild.premiumTier})\n\n` +
        `### 연결된 설정 요약\n` +
        `• **인증:** ${verificationSummary}\n` +
        `• **환영/퇴장:** ${data.welcome.enabled ? "환영 활성" : "환영 비활성"} / ${data.goodbye.enabled ? "퇴장 활성" : "퇴장 비활성"}\n` +
        `• **티켓:** ${data.tickets.enabled ? "활성" : "비활성"} | **개별 로그 채널:** ${logCount}개\n` +
        `• **조회 기준 시각:** <t:${nowUnix}:F>`;

      const iconUrl = guild.iconURL({ size: 256 });
      const top = iconUrl ? ComponentsV2Builder.section(headerText, { url: iconUrl }) : ComponentsV2Builder.text(headerText);

      const container = ComponentsV2Builder.container(
        [
          top,
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.emojiButton("RELOAD", "server_info_refresh")
          ),
        ],
        0x5865f2
      );

      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 2. /서버설정목록 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("서버설정목록")
      .setDescription("현재 등록된 서버 설정 항목을 조건별로 페이지 단위 조회합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      StorageManager.recordOperation(interaction.guild.id, "settings_list_view", interaction.user.id, "서버 설정 목록 조회");
      const container = buildServerSettingsPage(interaction.guild.id, "all", 1);
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 3. /멤버정보 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("멤버정보")
      .setDescription("대상 멤버의 ID, 유형, 생성 시각, 상태 및 연결된 서버 설정을 조회합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addUserOption((opt) => opt.setName("대상").setDescription("조회할 멤버 (기본: 본인)")),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const targetUser = interaction.options.getUser("대상") || interaction.user;
      const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
      const data = StorageManager.getGuildData(interaction.guild.id);

      const createdUnix = Math.floor(targetUser.createdTimestamp / 1000);
      const joinedUnix = member?.joinedTimestamp ? Math.floor(member.joinedTimestamp / 1000) : null;
      const nowUnix = Math.floor(Date.now() / 1000);

      const canSeeMod = interaction.memberPermissions.has(PermissionFlagsBits.ModerateMembers);
      const activeWarns = data.warnings.filter((w) => w.userId === targetUser.id && w.active).length;
      const pointRec = data.points[targetUser.id];
      const verifiedSessions = data.verificationSessions.filter((v) => v.userId === targetUser.id && v.status === "verified");

      const body =
        `# ${EMOJI_STRINGS.SEARCH} 멤버 상세 정보\n` +
        `• **대상:** <@${targetUser.id}> (\`${targetUser.tag}\`)\n` +
        `• **대상 ID:** \`${targetUser.id}\` | **유형:** ${targetUser.bot ? "봇 계정" : "일반 사용자"}\n` +
        `• **계정 생성 시각:** <t:${createdUnix}:F> (<t:${createdUnix}:R>)\n` +
        `• **서버 입장 시각:** ${joinedUnix ? `<t:${joinedUnix}:F> (<t:${joinedUnix}:R>)` : "서버 미참여"}\n` +
        `• **현재 상태:** ${member?.communicationDisabledUntilTimestamp && member.communicationDisabledUntilTimestamp > Date.now() ? "타임아웃 중" : member ? "정상 활동" : "미참여"}\n` +
        `• **보유 역할 수:** ${member ? `${Math.max(0, member.roles.cache.size - 1)}개` : "없음"}\n\n` +
        `### 연결된 서버 데이터\n` +
        `• **활성 경고:** ${canSeeMod ? `${activeWarns}건` : "권한 없음 (비공개)"}\n` +
        `• **인증 완료 수단:** ${verifiedSessions.length > 0 ? verifiedSessions.map((v) => v.method).join(", ") : "없음"}\n` +
        `• **보유 포인트 / 레벨:** ${pointRec ? `${pointRec.points.toLocaleString()}P / Lv.${pointRec.level || 1}` : "0P / Lv.1"}\n` +
        `• **조회 기준 시각:** <t:${nowUnix}:F>`;

      const avatarUrl = targetUser.displayAvatarURL({ size: 256 });
      const container = ComponentsV2Builder.container(
        [ComponentsV2Builder.section(body, { url: avatarUrl })],
        0x5865f2
      );

      StorageManager.recordOperation(
        interaction.guild.id,
        "member_info_view",
        interaction.user.id,
        `<@${targetUser.id}> 멤버 정보 조회`,
        targetUser.id
      );

      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 4. /봇상태 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("봇상태")
      .setDescription("Sora 봇의 현재 상태와 활동 메시지를 비교한 뒤 변경합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addStringOption((opt) =>
        opt
          .setName("상태")
          .setDescription("온라인 상태")
          .addChoices(
            { name: "온라인 (online)", value: "online" },
            { name: "자리 비움 (idle)", value: "idle" },
            { name: "다른 용무 중 (dnd)", value: "dnd" }
          )
      )
      .addStringOption((opt) => opt.setName("활동문구").setDescription("봇 상태 메시지")),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const client = interaction.client;
      const rawStatus = client.user?.presence?.status || "online";
      const currentStatus: PresenceStatusData = rawStatus === "offline" ? "online" : rawStatus;
      const currentActivity = client.user?.presence?.activities?.[0]?.name || "설정된 문구 없음";

      const nextStatus: PresenceStatusData = (interaction.options.getString("상태") as PresenceStatusData | null) ?? currentStatus;
      const nextActivity = interaction.options.getString("활동문구") ?? currentActivity;

      if (!interaction.options.getString("상태") && !interaction.options.getString("활동문구")) {
        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.SORA} 현재 Sora 봇 상태\n• **온라인 상태:** \`${currentStatus}\`\n• **활동 문구:** \`${currentActivity}\`\n• **WebSocket 지연:** ${client.ws.ping}ms\n• **참여 서버 수:** ${client.guilds.cache.size}개`
            ),
          ],
          0x5865f2
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
        return;
      }

      if (nextStatus === currentStatus && nextActivity === currentActivity) {
        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.EXCLAMATION} 변경 사항 없음\n현재 상태(\`${currentStatus}\`, \`${currentActivity}\`)와 동일하여 변경을 건너뛰었습니다.`
            ),
          ],
          0xfee75c
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
        return;
      }

      try {
        client.user?.setPresence({
          status: nextStatus,
          activities: nextActivity && nextActivity !== "설정된 문구 없음" ? [{ name: nextActivity, type: ActivityType.Watching }] : [],
        });

        StorageManager.recordOperation(
          interaction.guild.id,
          "bot_status_update",
          interaction.user.id,
          `봇 상태 변경: ${currentStatus} -> ${nextStatus} (${nextActivity})`
        );

        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.CHECK} 봇 상태 변경 완료\n• **온라인 상태:** \`${currentStatus}\` → \`${nextStatus}\`\n• **활동 문구:** \`${currentActivity}\` → \`${nextActivity}\``
            ),
          ],
          0x57f287
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
      } catch (err: any) {
        await interaction.reply({ content: `Discord API 상태 변경 거부: ${err.message}`, ephemeral: true });
      }
    },
  },
];
