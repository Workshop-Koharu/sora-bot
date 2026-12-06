import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
  ChannelType,
  GuildChannel,
  TextChannel,
  ButtonStyle,
} from "discord.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { StorageManager } from "../database/storage.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";
import { LogService } from "../services/logging.js";

export const channelCommands = [
  // 1. /채널잠금 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("채널잠금")
      .setDescription("지정 채널(또는 현재 채널)의 메시지 전송을 잠그거나 해제합니다. (관리자 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
      .addStringOption((opt) =>
        opt
          .setName("동작")
          .setDescription("잠금 또는 잠금 해제 선택")
          .setRequired(true)
          .addChoices(
            { name: "잠금", value: "lock" },
            { name: "잠금 해제", value: "unlock" }
          )
      )
      .addChannelOption((opt) =>
        opt
          .setName("채널")
          .setDescription("대상 채널 (미지정 시 현재 보고 있는 채널)")
          .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum)
      ),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
        await interaction.reply({ content: "채널 관리 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const action = interaction.options.getString("동작", true);
      const targetChannel = (interaction.options.getChannel("채널") || interaction.channel) as TextChannel;

      if (!targetChannel || !("permissionOverwrites" in targetChannel)) {
        await interaction.reply({ content: "권한을 제어할 수 있는 유효한 채널이 아닙니다.", ephemeral: true });
        return;
      }

      const everyoneRole = interaction.guild.roles.everyone;
      const existingOverwrite = targetChannel.permissionOverwrites.cache.get(everyoneRole.id);
      const isCurrentlyLocked = existingOverwrite?.deny.has(PermissionFlagsBits.SendMessages) ?? false;

      if (action === "lock" && isCurrentlyLocked) {
        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.EXCLAMATION} 이미 잠겨 있는 채널입니다\n<#${targetChannel.id}> 채널은 이미 일반 멤버의 메시지 전송이 차단(잠금) 상태입니다.`
            ),
          ],
          0xfee75c
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
        return;
      }

      if (action === "unlock" && !isCurrentlyLocked) {
        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.EXCLAMATION} 잠금 해제가 불가능합니다\n<#${targetChannel.id}> 채널은 현재 잠금이 설정되어 있지 않습니다.`
            ),
          ],
          0xfee75c
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
        return;
      }

      try {
        const shouldLock = action === "lock";
        await targetChannel.permissionOverwrites.edit(everyoneRole, {
          SendMessages: shouldLock ? false : null,
        });

        const data = StorageManager.getGuildData(interaction.guild.id);
        data.moderationAudit.unshift({
          id: `mod_${Date.now()}`,
          guildId: interaction.guild.id,
          type: shouldLock ? "channel_lock" : "channel_unlock",
          targetId: targetChannel.id,
          moderatorId: interaction.user.id,
          createdAt: new Date().toISOString(),
        });
        StorageManager.saveGuildData(data);
        StorageManager.recordOperation(
          interaction.guild.id,
          shouldLock ? "channel_lock" : "channel_unlock",
          interaction.user.id,
          `<#${targetChannel.id}> 채널 ${shouldLock ? "잠금" : "잠금 해제"}`,
          targetChannel.id
        );

        await LogService.sendLog(interaction.guild, "moderation", {
          title: shouldLock ? "채널 잠금 처리" : "채널 잠금 해제",
          description: `• **채널:** <#${targetChannel.id}>\n• **실행자:** <@${interaction.user.id}>`,
          color: shouldLock ? 0xed4245 : 0x57f287,
        });

        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${shouldLock ? EMOJI_STRINGS.EXCLAMATION : EMOJI_STRINGS.CHECK} 채널 ${shouldLock ? "잠금 완료" : "잠금 해제 완료"}\n<#${targetChannel.id}> 채널의 일반 멤버 채팅이 ${shouldLock ? "**잠금(금지)**" : "**해제(허용)**"}되었습니다.`
            ),
          ],
          shouldLock ? 0xed4245 : 0x57f287
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
      } catch (err: any) {
        await interaction.reply({ content: `채널 잠금 처리 실패: ${err.message}`, ephemeral: true });
      }
    },
  },

  // 2. /채널삭제 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("채널삭제")
      .setDescription("지정 채널(또는 현재 채널)을 삭제합니다. 실행 전 확인을 거칩니다. (관리자 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
      .addChannelOption((opt) =>
        opt.setName("채널").setDescription("삭제할 채널 (미지정 시 현재 보고 있는 채널)")
      ),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
        await interaction.reply({ content: "채널 관리 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const targetChannel = (interaction.options.getChannel("채널") || interaction.channel) as GuildChannel;
      if (!targetChannel || !("deletable" in targetChannel)) {
        await interaction.reply({ content: "삭제할 수 있는 유효한 채널이 아닙니다.", ephemeral: true });
        return;
      }

      if (!targetChannel.deletable) {
        await interaction.reply({ content: "봇 권한이 부족하여 이 채널을 삭제할 수 없습니다.", ephemeral: true });
        return;
      }

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.EXCLAMATION} 채널 삭제 최종 확인\n\n• **대상 채널:** <#${targetChannel.id}> (\`${targetChannel.name}\`)\n• **채널 ID:** \`${targetChannel.id}\`\n• **영향 범위:** 채널 내 모든 메시지와 설정이 영구적으로 삭제되며 되돌릴 수 없습니다.\n\n정말로 이 채널을 삭제하시겠습니까?`
          ),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.emojiButton("CHECK", `confirm_channel_delete_${targetChannel.id}`, {
              style: ButtonStyle.Danger,
            }),
            ComponentsV2Builder.emojiButton("CANCEL", "cancel_action", {
              style: ButtonStyle.Secondary,
            })
          ),
        ],
        0xed4245
      );

      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 3. /채널설정 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("채널설정")
      .setDescription("채널 이름 및 역할별 모든 Discord 권한을 세부 설정합니다. (관리자 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
      .addChannelOption((opt) =>
        opt.setName("채널").setDescription("설정할 채널 (미지정 시 현재 채널)")
      ),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
        await interaction.reply({ content: "채널 관리 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const targetChannel = (interaction.options.getChannel("채널") || interaction.channel) as GuildChannel;
      if (!targetChannel || !("permissionOverwrites" in targetChannel)) {
        await interaction.reply({ content: "권한을 설정할 수 있는 유효한 채널이 아닙니다.", ephemeral: true });
        return;
      }

      const slowmode = "rateLimitPerUser" in targetChannel ? (targetChannel as TextChannel).rateLimitPerUser : 0;
      const nsfw = "nsfw" in targetChannel ? (targetChannel as TextChannel).nsfw : false;

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SETTINGS} 채널 통합 설정 패널\n• **대상 채널:** <#${targetChannel.id}> (\`${targetChannel.name}\`)\n• **채널 ID:** \`${targetChannel.id}\`\n• **슬로우모드:** ${slowmode}초 | **연령제한(NSFW):** ${nsfw ? "활성" : "비활성"}\n\n아래에서 채널 이름/주제 변경, 느린모드/NSFW 토글, 또는 **역할을 선택해 모든 Discord 채널 권한**을 설정할 수 있습니다.`
          ),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.roleSelect(
              `chcfg_role_select_${targetChannel.id}`,
              "권한을 편집할 역할을 선택하세요"
            )
          ),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.button("이름/주제/느린모드 변경", `chcfg_modal_${targetChannel.id}`, ButtonStyle.Primary),
            ComponentsV2Builder.button(nsfw ? "NSFW 끄기" : "NSFW 켜기", `chcfg_nsfw_${targetChannel.id}`, ButtonStyle.Secondary),
            ComponentsV2Builder.emojiButton("CANCEL", "cancel_action")
          ),
        ],
        0x5865f2
      );

      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },
];
