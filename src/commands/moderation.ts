import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextChannel,
} from "discord.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { StorageManager } from "../database/storage.js";
import { WarningRecord } from "../types/index.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";
import { LogService } from "../services/logging.js";

export function buildWarningListContainer(guildId: string, filter: string, page: number) {
  const data = StorageManager.getGuildData(guildId);
  const filtered =
    filter === "active"
      ? data.warnings.filter((w) => w.active)
      : filter === "removed"
      ? data.warnings.filter((w) => !w.active)
      : data.warnings;

  const perPage = 6;
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const slice = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  const lines =
    slice.length > 0
      ? slice.map(
          (w, i) =>
            `${(safePage - 1) * perPage + i + 1}. \`${w.id}\` | <@${w.userId}> | ${w.active ? "활성" : "제거됨"}\n   └ 사유: ${w.reason} (처리: <@${w.moderatorId}>)`
        )
      : ["조건에 맞는 경고 내역이 없습니다."];

  return ComponentsV2Builder.container(
    [
      ComponentsV2Builder.text(
        `# ${EMOJI_STRINGS.EXCLAMATION} 서버 경고 목록\n• **필터:** \`${filter}\` | **페이지:** ${safePage} / ${totalPages} (총 ${filtered.length}건)\n\n${lines.join("\n")}`
      ),
      ComponentsV2Builder.separator(true, 1),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.stringSelect(
          "warn_list_filter",
          [
            { label: "전체 경고", value: "all", default: filter === "all" },
            { label: "활성 경고만", value: "active", default: filter === "active" },
            { label: "제거된 경고만", value: "removed", default: filter === "removed" },
          ],
          "경고 상태 필터 선택"
        )
      ),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.emojiButton("PREV", `warn_page_${filter}_${Math.max(1, safePage - 1)}`, {
          disabled: safePage <= 1,
        }),
        ComponentsV2Builder.emojiButton("NEXT", `warn_page_${filter}_${Math.min(totalPages, safePage + 1)}`, {
          disabled: safePage >= totalPages,
        }),
        ComponentsV2Builder.emojiButton("RELOAD", `warn_page_${filter}_${safePage}`)
      ),
    ],
    0x5865f2
  );
}

export function buildBanListContainer(bans: Array<{ userId: string; tag: string; reason: string }>, filter: string, page: number) {
  const filtered = filter
    ? bans.filter((b) => b.tag.toLowerCase().includes(filter.toLowerCase()) || b.userId.includes(filter) || b.reason.toLowerCase().includes(filter.toLowerCase()))
    : bans;

  const perPage = 6;
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const slice = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  const lines =
    slice.length > 0
      ? slice.map((b, i) => `${(safePage - 1) * perPage + i + 1}. **${b.tag}** (\`${b.userId}\`) — 사유: ${b.reason}`)
      : ["차단된 멤버가 없습니다."];

  return ComponentsV2Builder.container(
    [
      ComponentsV2Builder.text(
        `# ${EMOJI_STRINGS.EXCLAMATION} 서버 차단 목록\n• **검색/필터:** ${filter || "전체"} | **페이지:** ${safePage} / ${totalPages} (총 ${filtered.length}명)\n\n${lines.join("\n")}`
      ),
      ComponentsV2Builder.separator(true, 1),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.emojiButton("PREV", `banlist_page_${encodeURIComponent(filter)}_${Math.max(1, safePage - 1)}`, {
          disabled: safePage <= 1,
        }),
        ComponentsV2Builder.emojiButton("NEXT", `banlist_page_${encodeURIComponent(filter)}_${Math.min(totalPages, safePage + 1)}`, {
          disabled: safePage >= totalPages,
        }),
        ComponentsV2Builder.emojiButton("RELOAD", `banlist_page_${encodeURIComponent(filter)}_${safePage}`)
      ),
    ],
    0xed4245
  );
}

export const moderationCommands = [
  // 1. /경고 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("경고")
      .setDescription("대상 멤버에게 경고를 부여합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addUserOption((opt) => opt.setName("유저").setDescription("경고 대상 유저").setRequired(true))
      .addStringOption((opt) => opt.setName("사유").setDescription("경고 사유").setRequired(true)),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const targetUser = interaction.options.getUser("유저", true);
      const reason = interaction.options.getString("사유", true);
      if (targetUser.bot) {
        await interaction.reply({ content: "봇 계정에는 경고를 부여할 수 없습니다.", ephemeral: true });
        return;
      }

      const data = StorageManager.getGuildData(interaction.guild.id);
      const prevCount = data.warnings.filter((w) => w.userId === targetUser.id && w.active).length;

      const warnId = `warn_${Date.now()}`;
      const record: WarningRecord = {
        id: warnId,
        guildId: interaction.guild.id,
        userId: targetUser.id,
        moderatorId: interaction.user.id,
        reason,
        createdAt: new Date().toISOString(),
        active: true,
      };
      data.warnings.unshift(record);
      data.moderationAudit.unshift({
        id: `mod_${Date.now()}`,
        guildId: interaction.guild.id,
        type: "warn",
        targetId: targetUser.id,
        moderatorId: interaction.user.id,
        reason,
        createdAt: new Date().toISOString(),
      });
      StorageManager.saveGuildData(data);
      StorageManager.recordOperation(interaction.guild.id, "warn", interaction.user.id, `<@${targetUser.id}> 경고 부여 (${reason})`, targetUser.id);

      await LogService.sendLog(interaction.guild, "moderation", {
        title: "경고 부여",
        description: `• **대상:** <@${targetUser.id}>\n• **경고 ID:** \`${warnId}\`\n• **누적:** ${prevCount}회 → ${prevCount + 1}회\n• **사유:** ${reason}\n• **담당자:** <@${interaction.user.id}>`,
        color: 0xfee75c,
      });

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.EXCLAMATION} 경고 부여 완료\n• **대상:** <@${targetUser.id}>\n• **경고 ID:** \`${warnId}\`\n• **활성 경고 변화:** ${prevCount}회 → **${prevCount + 1}회**\n• **사유:** ${reason}`
          ),
        ],
        0xfee75c
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 2. /경고제거 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("경고제거")
      .setDescription("경고 ID의 상태를 확인한 뒤 활성 경고를 취소 처리합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addStringOption((opt) => opt.setName("경고id").setDescription("취소할 경고 ID").setRequired(true)),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const warnId = interaction.options.getString("경고id", true);
      const data = StorageManager.getGuildData(interaction.guild.id);
      const target = data.warnings.find((w) => w.id === warnId);

      if (!target) {
        await interaction.reply({ content: `경고 ID \`${warnId}\` 를 찾을 수 없습니다.`, ephemeral: true });
        return;
      }

      if (!target.active) {
        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.EXCLAMATION} 이미 처리된 경고입니다\n경고 \`${warnId}\` 는 이미 취소(제거) 처리되어 다시 취소할 수 없습니다.`
            ),
          ],
          0xfee75c
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
        return;
      }

      target.active = false;
      data.moderationAudit.unshift({
        id: `mod_${Date.now()}`,
        guildId: interaction.guild.id,
        type: "warn_remove",
        targetId: target.userId,
        moderatorId: interaction.user.id,
        reason: `경고 ${warnId} 취소`,
        createdAt: new Date().toISOString(),
      });
      StorageManager.saveGuildData(data);
      StorageManager.recordOperation(interaction.guild.id, "warn_remove", interaction.user.id, `경고 취소 (${warnId})`, target.userId);

      await LogService.sendLog(interaction.guild, "moderation", {
        title: "경고 취소 완료",
        description: `• **경고 ID:** \`${warnId}\`\n• **대상:** <@${target.userId}>\n• **담당자:** <@${interaction.user.id}>`,
        color: 0x57f287,
      });

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.CHECK} 경고 취소 완료\n• **경고 ID:** \`${warnId}\`\n• **대상:** <@${target.userId}>\n• **상태:** \`활성\` → \`취소됨\``
          ),
        ],
        0x57f287
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 3. /경고목록 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("경고목록")
      .setDescription("서버 경고 목록을 조건별로 페이지 단위 조회합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const container = buildWarningListContainer(interaction.guild.id, "active", 1);
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 4. /타임아웃 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("타임아웃")
      .setDescription("대상 멤버의 현재 상태를 확인하고 지정 시간(분) 동안 타임아웃합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addUserOption((opt) => opt.setName("유저").setDescription("대상 유저").setRequired(true))
      .addIntegerOption((opt) => opt.setName("분").setDescription("타임아웃 시간 (1~40320분)").setRequired(true).setMinValue(1).setMaxValue(40320))
      .addStringOption((opt) => opt.setName("사유").setDescription("사유")),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers)) {
        await interaction.reply({ content: "멤버 관리(타임아웃) 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const targetUser = interaction.options.getUser("유저", true);
      const minutes = interaction.options.getInteger("분", true);
      const reason = interaction.options.getString("사유") || "사유 미기재";
      const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);

      if (!member) {
        await interaction.reply({ content: "서버에 존재하지 않는 멤버입니다.", ephemeral: true });
        return;
      }
      if (!member.moderatable) {
        await interaction.reply({ content: "역할 계층 또는 권한 부족으로 이 멤버를 타임아웃할 수 없습니다.", ephemeral: true });
        return;
      }

      const prevState = member.isCommunicationDisabled() ? "타임아웃 중" : "정상";
      try {
        await member.timeout(minutes * 60 * 1000, reason);
        const data = StorageManager.getGuildData(interaction.guild.id);
        data.moderationAudit.unshift({
          id: `mod_${Date.now()}`,
          guildId: interaction.guild.id,
          type: "timeout",
          targetId: targetUser.id,
          moderatorId: interaction.user.id,
          reason: `${minutes}분 — ${reason}`,
          createdAt: new Date().toISOString(),
        });
        StorageManager.saveGuildData(data);
        StorageManager.recordOperation(interaction.guild.id, "timeout", interaction.user.id, `<@${targetUser.id}> ${minutes}분 타임아웃`, targetUser.id);

        await LogService.sendLog(interaction.guild, "moderation", {
          title: "타임아웃 적용",
          description: `• **대상:** <@${targetUser.id}>\n• **시간:** ${minutes}분\n• **사유:** ${reason}\n• **담당자:** <@${interaction.user.id}>`,
          color: 0xf59e0b,
        });

        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.CHECK} 타임아웃 적용 완료\n• **대상:** <@${targetUser.id}>\n• **상태 변화:** \`${prevState}\` → \`${minutes}분 타임아웃\`\n• **사유:** ${reason}`
            ),
          ],
          0xf59e0b
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
      } catch (err: any) {
        await interaction.reply({ content: `Discord API 거부: ${err.message}`, ephemeral: true });
      }
    },
  },

  // 5. /타임아웃해제 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("타임아웃해제")
      .setDescription("현재 타임아웃 상태를 확인한 뒤 타임아웃을 해제합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addUserOption((opt) => opt.setName("유저").setDescription("대상 유저").setRequired(true))
      .addStringOption((opt) => opt.setName("사유").setDescription("해제 사유 (필수 기록)").setRequired(true)),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers)) {
        await interaction.reply({ content: "타임아웃 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const targetUser = interaction.options.getUser("유저", true);
      const reason = interaction.options.getString("사유", true);
      const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);

      if (!member) {
        await interaction.reply({ content: "서버에 존재하지 않는 멤버입니다.", ephemeral: true });
        return;
      }
      if (!member.isCommunicationDisabled()) {
        await interaction.reply({ content: `<@${targetUser.id}> 님은 현재 타임아웃 상태가 아닙니다.`, ephemeral: true });
        return;
      }
      if (!member.moderatable) {
        await interaction.reply({ content: "봇 권한이 부족하여 타임아웃을 해제할 수 없습니다.", ephemeral: true });
        return;
      }

      try {
        await member.timeout(null, reason);
        const data = StorageManager.getGuildData(interaction.guild.id);
        data.moderationAudit.unshift({
          id: `mod_${Date.now()}`,
          guildId: interaction.guild.id,
          type: "timeout_remove",
          targetId: targetUser.id,
          moderatorId: interaction.user.id,
          reason,
          createdAt: new Date().toISOString(),
        });
        StorageManager.saveGuildData(data);
        StorageManager.recordOperation(interaction.guild.id, "timeout_remove", interaction.user.id, `<@${targetUser.id}> 타임아웃 해제`, targetUser.id);

        await LogService.sendLog(interaction.guild, "moderation", {
          title: "타임아웃 해제",
          description: `• **대상:** <@${targetUser.id}>\n• **해제 사유:** ${reason}\n• **담당자:** <@${interaction.user.id}>`,
          color: 0x57f287,
        });

        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.CHECK} 타임아웃 해제 완료\n• **대상:** <@${targetUser.id}>\n• **상태 변화:** \`타임아웃 중\` → \`정상 해제\`\n• **사유:** ${reason}`
            ),
          ],
          0x57f287
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
      } catch (err: any) {
        await interaction.reply({ content: `Discord API 거부: ${err.message}`, ephemeral: true });
      }
    },
  },

  // 6. /킥 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("킥")
      .setDescription("대상 멤버를 서버에서 추방합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addUserOption((opt) => opt.setName("유저").setDescription("추방할 유저").setRequired(true))
      .addStringOption((opt) => opt.setName("사유").setDescription("추방 사유")),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.KickMembers)) {
        await interaction.reply({ content: "멤버 추방 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const targetUser = interaction.options.getUser("유저", true);
      const reason = interaction.options.getString("사유") || "사유 미기재";
      const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);

      if (!member) {
        await interaction.reply({ content: "서버에 없는 유저입니다.", ephemeral: true });
        return;
      }
      if (!member.kickable) {
        await interaction.reply({ content: "권한 부족 또는 역할 계층 문제로 추방할 수 없습니다.", ephemeral: true });
        return;
      }

      try {
        await member.kick(reason);
        const data = StorageManager.getGuildData(interaction.guild.id);
        data.moderationAudit.unshift({
          id: `mod_${Date.now()}`,
          guildId: interaction.guild.id,
          type: "kick",
          targetId: targetUser.id,
          moderatorId: interaction.user.id,
          reason,
          createdAt: new Date().toISOString(),
        });
        StorageManager.saveGuildData(data);
        StorageManager.recordOperation(interaction.guild.id, "kick", interaction.user.id, `<@${targetUser.id}> 추방`, targetUser.id);

        await LogService.sendLog(interaction.guild, "moderation", {
          title: "멤버 추방 (킥)",
          description: `• **대상:** <@${targetUser.id}> (\`${targetUser.tag}\`)\n• **사유:** ${reason}\n• **담당자:** <@${interaction.user.id}>`,
          color: 0xed4245,
        });

        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.CHECK} 멤버 추방 완료\n• **대상:** ${targetUser.tag} (\`${targetUser.id}\`)\n• **사유:** ${reason}`
            ),
          ],
          0xed4245
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
      } catch (err: any) {
        await interaction.reply({ content: `Discord API 거부: ${err.message}`, ephemeral: true });
      }
    },
  },

  // 7. /밴 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("밴")
      .setDescription("대상 유저를 서버에서 차단합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addUserOption((opt) => opt.setName("유저").setDescription("차단할 유저").setRequired(true))
      .addStringOption((opt) => opt.setName("사유").setDescription("차단 사유")),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.BanMembers)) {
        await interaction.reply({ content: "멤버 차단 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const targetUser = interaction.options.getUser("유저", true);
      const reason = interaction.options.getString("사유") || "사유 미기재";
      const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);

      if (member && !member.bannable) {
        await interaction.reply({ content: "권한 부족 또는 역할 계층 문제로 차단할 수 없습니다.", ephemeral: true });
        return;
      }

      try {
        await interaction.guild.members.ban(targetUser.id, { reason });
        const data = StorageManager.getGuildData(interaction.guild.id);
        data.moderationAudit.unshift({
          id: `mod_${Date.now()}`,
          guildId: interaction.guild.id,
          type: "ban",
          targetId: targetUser.id,
          moderatorId: interaction.user.id,
          reason,
          createdAt: new Date().toISOString(),
        });
        StorageManager.saveGuildData(data);
        StorageManager.recordOperation(interaction.guild.id, "ban", interaction.user.id, `<@${targetUser.id}> 차단`, targetUser.id);

        await LogService.sendLog(interaction.guild, "moderation", {
          title: "멤버 차단 (밴)",
          description: `• **대상:** <@${targetUser.id}> (\`${targetUser.tag}\`)\n• **사유:** ${reason}\n• **담당자:** <@${interaction.user.id}>`,
          color: 0xed4245,
        });

        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.CHECK} 멤버 차단 완료\n• **대상:** ${targetUser.tag} (\`${targetUser.id}\`)\n• **사유:** ${reason}`
            ),
          ],
          0xed4245
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
      } catch (err: any) {
        await interaction.reply({ content: `Discord API 거부: ${err.message}`, ephemeral: true });
      }
    },
  },

  // 8. /밴해제 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("밴해제")
      .setDescription("차단 상태를 확인한 뒤 차단을 해제합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addStringOption((opt) => opt.setName("유저id").setDescription("차단 해제할 유저 ID").setRequired(true))
      .addStringOption((opt) => opt.setName("사유").setDescription("해제 사유")),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.BanMembers)) {
        await interaction.reply({ content: "차단 해제 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const targetId = interaction.options.getString("유저id", true).trim();
      const reason = interaction.options.getString("사유") || "차단 해제";

      const banInfo = await interaction.guild.bans.fetch(targetId).catch(() => null);
      if (!banInfo) {
        await interaction.reply({ content: `유저 ID \`${targetId}\` 는 현재 차단 목록에 없습니다.`, ephemeral: true });
        return;
      }

      try {
        await interaction.guild.members.unban(targetId, reason);
        const data = StorageManager.getGuildData(interaction.guild.id);
        data.moderationAudit.unshift({
          id: `mod_${Date.now()}`,
          guildId: interaction.guild.id,
          type: "unban",
          targetId,
          moderatorId: interaction.user.id,
          reason,
          createdAt: new Date().toISOString(),
        });
        StorageManager.saveGuildData(data);
        StorageManager.recordOperation(interaction.guild.id, "unban", interaction.user.id, `${targetId} 차단 해제`, targetId);

        await LogService.sendLog(interaction.guild, "moderation", {
          title: "차단 해제 (언밴)",
          description: `• **대상:** \`${banInfo.user.tag}\` (\`${targetId}\`)\n• **사유:** ${reason}\n• **담당자:** <@${interaction.user.id}>`,
          color: 0x57f287,
        });

        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.CHECK} 차단 해제 완료\n• **대상:** ${banInfo.user.tag} (\`${targetId}\`)\n• **상태:** \`차단됨\` → \`해제됨\``
            ),
          ],
          0x57f287
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
      } catch (err: any) {
        await interaction.reply({ content: `Discord API 거부: ${err.message}`, ephemeral: true });
      }
    },
  },

  // 9. /차단목록 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("차단목록")
      .setDescription("서버의 차단 목록을 조건별로 페이지 단위 조회합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addStringOption((opt) => opt.setName("검색어").setDescription("유저명, ID 또는 사유 필터")),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.BanMembers)) {
        await interaction.reply({ content: "차단 목록 조회 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const filter = interaction.options.getString("검색어") || "";
      const fetched = await interaction.guild.bans.fetch().catch(() => null);
      if (!fetched) {
        await interaction.reply({ content: "차단 목록을 불러올 수 없습니다.", ephemeral: true });
        return;
      }

      const bans = fetched.map((b) => ({
        userId: b.user.id,
        tag: b.user.tag,
        reason: b.reason || "사유 없음",
      }));

      const container = buildBanListContainer(bans, filter, 1);
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 10. /청소 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("청소")
      .setDescription("메시지를 정밀 필터링하여 대량 삭제합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addIntegerOption((opt) => opt.setName("개수").setDescription("삭제할 개수 (1~100)").setRequired(true).setMinValue(1).setMaxValue(100))
      .addUserOption((opt) => opt.setName("유저").setDescription("특정 유저의 메시지만 삭제"))
      .addStringOption((opt) =>
        opt
          .setName("필터")
          .setDescription("대상 필터")
          .addChoices(
            { name: "전체 메시지", value: "all" },
            { name: "봇 메시지만", value: "bots" },
            { name: "파일/이미지 포함만", value: "files" }
          )
      ),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
        await interaction.reply({ content: "메시지 관리 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const channel = interaction.channel as TextChannel;
      if (!channel || !("bulkDelete" in channel)) {
        await interaction.reply({ content: "메시지를 청소할 수 없는 채널입니다.", ephemeral: true });
        return;
      }

      const count = interaction.options.getInteger("개수", true);
      const targetUser = interaction.options.getUser("유저");
      const filter = interaction.options.getString("필터") || "all";

      const fetched = await channel.messages.fetch({ limit: count });
      const filtered = fetched.filter((m) => {
        if (targetUser && m.author.id !== targetUser.id) return false;
        if (filter === "bots" && !m.author.bot) return false;
        if (filter === "files" && m.attachments.size === 0) return false;
        return true;
      });

      const deleted = await channel.bulkDelete(filtered, true);
      await LogService.sendLog(interaction.guild, "messageBulkDelete", {
        title: "메시지 대량 청소",
        description: `• **채널:** <#${channel.id}>\n• **삭제 수:** ${deleted.size}개\n• **필터:** ${filter}${targetUser ? ` (대상: <@${targetUser.id}>)` : ""}\n• **담당자:** <@${interaction.user.id}>`,
        color: 0xf59e0b,
      });

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.TRASH} 메시지 청소 완료\n<#${channel.id}> 채널에서 **${deleted.size}개**의 메시지를 삭제했습니다.`
          ),
        ],
        0x57f287
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },
];
