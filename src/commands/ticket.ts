import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
  ButtonStyle,
} from "discord.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { StorageManager } from "../database/storage.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";

export function buildTicketConfigContainer(guildId: string) {
  const data = StorageManager.getGuildData(guildId);
  const t = data.tickets;
  const catList =
    t.categories && t.categories.length > 0
      ? t.categories.map((c, i) => `${i + 1}. **${c.label}** (\`${c.id}\`) — ${c.description}`).join("\n")
      : "등록된 문의 카테고리가 없습니다.";

  return ComponentsV2Builder.container(
    [
      ComponentsV2Builder.text(
        `# ${EMOJI_STRINGS.SETTINGS} 고객지원 티켓 통합 구성 센터\n\n` +
          `• **상태:** ${t.enabled ? "활성화됨" : "비활성"}\n` +
          `• **패널 채널:** ${t.channelId ? `<#${t.channelId}>` : "미지정"}\n` +
          `• **티켓 생성 카테고리:** ${t.categoryId ? `<#${t.categoryId}>` : "미지정"}\n` +
          `• **기본 담당 역할:** ${t.supportRoleId ? `<@&${t.supportRoleId}>` : "미지정"}\n` +
          `• **트랜스크립트/로그 채널:** ${t.logChannelId ? `<#${t.logChannelId}>` : "미지정"}\n` +
          `• **유저당 동시 티켓 제한:** ${t.maxOpenPerUser ?? 2}개 | **자동 마감:** ${t.autoCloseHours ?? 24}시간\n` +
          `• **세부 옵션:** 사전 모달(${t.preOpenModal !== false ? "ON" : "OFF"}) / 종료 확인(${t.confirmClose !== false ? "ON" : "OFF"}) / 재오픈(${t.allowReopen !== false ? "ON" : "OFF"})\n\n` +
          `### 등록된 문의 유형\n${catList}`
      ),
      ComponentsV2Builder.separator(true, 1),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.channelSelect("tktcfg_panel_channel", "패널 게시 채널 선택")
      ),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.roleSelect("tktcfg_support_role", "담당 운영진 역할 선택")
      ),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.button("세부 옵션/환영문구 모달", "tktcfg_modal_options", ButtonStyle.Primary),
        ComponentsV2Builder.button("유형 추가", "tktcfg_add_category", ButtonStyle.Secondary),
        ComponentsV2Builder.button("옵션 토글(모달/확인/재오픈)", "tktcfg_toggle_flags", ButtonStyle.Secondary)
      ),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.button("패널 즉시 전송", "tktcfg_send_panel", ButtonStyle.Success),
        ComponentsV2Builder.emojiButton("RELOAD", "tktcfg_refresh"),
        ComponentsV2Builder.emojiButton("CANCEL", "cancel_action")
      ),
    ],
    0x5865f2
  );
}

export const ticketCommand = {
  data: new SlashCommandBuilder()
    .setName("문의구성")
    .setDescription("1:1 문의 티켓의 패널, 카테고리, 담당 역할, 로그, 자동마감, 유형을 커스텀 구성합니다. (관리자 전용)")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      await interaction.reply({ content: "관리자 권한이 필요합니다.", ephemeral: true });
      return;
    }

    const container = buildTicketConfigContainer(interaction.guild.id);
    await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
  },
};
