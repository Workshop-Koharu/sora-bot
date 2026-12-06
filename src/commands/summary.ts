import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
  ButtonStyle,
} from "discord.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { StorageManager } from "../database/storage.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";

export function buildSummaryPayload(
  guildId: string,
  guildName: string,
  memberCount: number,
  periodName: "일일" | "주간" | "월간",
  days: number
) {
  const data = StorageManager.getGuildData(guildId);
  const now = Date.now();
  const startTime = now - days * 24 * 60 * 60 * 1000;
  const startUnix = Math.floor(startTime / 1000);
  const endUnix = Math.floor(now / 1000);

  const recentWarns = data.warnings.filter((w) => new Date(w.createdAt).getTime() >= startTime);
  const recentMod = data.moderationAudit.filter((m) => new Date(m.createdAt).getTime() >= startTime);
  const recentTickets = data.ticketSessions.filter((t) => new Date(t.createdAt).getTime() >= startTime);
  const recentVerifications = data.verificationSessions.filter((v) => new Date(v.createdAt).getTime() >= startTime);
  const recentOps = (data.operationalHistory || []).filter((o) => new Date(o.createdAt).getTime() >= startTime);

  return ComponentsV2Builder.container(
    [
      ComponentsV2Builder.text(
        `# ${EMOJI_STRINGS.KCS} ${guildName} ${periodName} 운영 요약\n• **집계 기간:** <t:${startUnix}:f> ~ <t:${endUnix}:f> (최근 ${days}일)\n• **조회 기준 시각:** <t:${endUnix}:F>\n\n### 핵심 지표\n• **경고 부여:** ${recentWarns.length}건\n• **제재/채널 조치:** ${recentMod.length}건\n• **신규 티켓:** ${recentTickets.length}건\n• **인증 시도/완료:** ${recentVerifications.length}건 (완료 ${recentVerifications.filter((v) => v.status === "verified").length}건)\n• **설정/운영 이력:** ${recentOps.length}건\n• **현재 서버 멤버:** ${memberCount.toLocaleString()}명`
      ),
      ComponentsV2Builder.separator(true, 1),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.button("제재 세부내역", `summary_detail_mod_${days}`, ButtonStyle.Secondary),
        ComponentsV2Builder.button("운영 이력", `summary_detail_ops_${days}`, ButtonStyle.Secondary),
        ComponentsV2Builder.emojiButton("RELOAD", `summary_refresh_${days}`)
      ),
    ],
    0x5865f2
  );
}

function makeSummaryCmd(name: string, periodName: "일일" | "주간" | "월간", days: number) {
  return {
    data: new SlashCommandBuilder()
      .setName(name)
      .setDescription(`최근 ${days}일간의 서버 운영 변경과 핵심 수치를 요약합니다. (관리자 전용)`)
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "관리자 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const container = buildSummaryPayload(
        interaction.guild.id,
        interaction.guild.name,
        interaction.guild.memberCount,
        periodName,
        days
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  };
}

export const summaryCommands = [
  makeSummaryCmd("일일요약", "일일", 1),
  makeSummaryCmd("주간요약", "주간", 7),
  makeSummaryCmd("월간요약", "월간", 30),
];
