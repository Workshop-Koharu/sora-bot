import {
  AttachmentBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChannelType,
  Guild,
  PermissionFlagsBits,
  StringSelectMenuInteraction,
  TextChannel,
  User,
} from "discord.js";
import { StorageManager } from "../database/storage.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { TicketSession } from "../types/index.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";
import { LogService } from "./logging.js";

export class TicketService {
  public static async openTicket(
    interaction: StringSelectMenuInteraction | any,
    categoryId: string,
    preOpenInfo?: { subject: string; desc: string }
  ): Promise<void> {
    const guild: Guild = interaction.guild;
    const user: User = interaction.user;
    if (!guild) return;

    const data = StorageManager.getGuildData(guild.id);
    const maxOpen = data.tickets.maxOpenPerUser ?? 2;
    const userOpen = data.ticketSessions.filter((t) => t.userId === user.id && t.status !== "closed");
    if (userOpen.length >= maxOpen) {
      await interaction.reply({
        content: `동시에 열 수 있는 티켓은 최대 **${maxOpen}개**입니다. 기존 티켓을 먼저 종료해 주세요.`,
        ephemeral: true,
      });
      return;
    }

    const { channel } = await this.createTicket(guild, user, categoryId, preOpenInfo);
    await interaction.reply({
      content: `${EMOJI_STRINGS.CHECK} 문의 티켓이 생성되었습니다: <#${channel.id}>`,
      ephemeral: true,
    });
  }

  public static async createTicket(
    guild: Guild,
    user: User,
    categoryId: string,
    preOpenInfo?: { subject: string; desc: string }
  ): Promise<{ channel: TextChannel; session: TicketSession }> {
    const data = StorageManager.getGuildData(guild.id);
    const catConfig = data.tickets.categories.find((c) => c.id === categoryId) || {
      id: "general",
      label: "일반 문의",
      description: "문의",
    };

    const channelName = `ticket-${user.username.replace(/[^a-zA-Z0-9가-힣-_]/g, "").slice(0, 8) || "user"}-${Date.now().toString().slice(-4)}`;

    const permissionOverwrites = [
      {
        id: guild.id,
        deny: [PermissionFlagsBits.ViewChannel],
      },
      {
        id: user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
        ],
      },
      {
        id: guild.client.user!.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ManageChannels,
          PermissionFlagsBits.EmbedLinks,
        ],
      },
    ];

    const roleToPing = (catConfig as any).mentionRoleId || data.tickets.supportRoleId;
    if (roleToPing) {
      permissionOverwrites.push({
        id: roleToPing,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      });
    }

    const channel = await guild.channels.create({
      name: channelName,
      type: ChannelType.GuildText,
      parent: data.tickets.categoryId || undefined,
      permissionOverwrites,
    });

    const session: TicketSession = {
      id: `tkt_${Date.now()}`,
      guildId: guild.id,
      channelId: channel.id,
      userId: user.id,
      category: catConfig.label,
      status: "open",
      createdAt: new Date().toISOString(),
    };

    data.ticketSessions.push(session);
    StorageManager.saveGuildData(data);

    const extraInfo = preOpenInfo
      ? `\n\n### 사전 접수 내용\n• **제목:** ${preOpenInfo.subject}\n• **내용:** ${preOpenInfo.desc}`
      : "";
    const welcomeText = data.tickets.welcomeMessage || "문의 내용을 상세히 작성해 주시면 담당자가 빠르게 확인 후 답변드리겠습니다.";

    const ticketEmbed = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.SORA} ${catConfig.label} 티켓\n• **문의자:** <@${user.id}>${roleToPing ? `\n• **담당 역할:** <@&${roleToPing}>` : ""}\n\n${welcomeText}${extraInfo}`
        ),
        ComponentsV2Builder.separator(true, 1),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.button("담당자 배정 (Claim)", "ticket_claim", ButtonStyle.Primary),
          ComponentsV2Builder.button("티켓 종료", "ticket_close_btn", ButtonStyle.Danger)
        ),
      ],
      0x5865f2
    );

    await channel.send(ComponentsV2Builder.formatMessage(ticketEmbed));
    await LogService.sendLog(guild, "ticket", {
      title: "새 문의 티켓 개설",
      description: `• **유형:** ${catConfig.label}\n• **문의자:** <@${user.id}>\n• **채널:** <#${channel.id}>`,
      color: 0x57f287,
    });

    return { channel, session };
  }

  public static async claimTicket(interaction: ButtonInteraction): Promise<void> {
    if (!interaction.guild || !interaction.channel) return;
    const data = StorageManager.getGuildData(interaction.guild.id);
    const session = data.ticketSessions.find((s) => s.channelId === interaction.channelId);
    if (!session) {
      await interaction.reply({ content: "티켓 세션 정보를 찾을 수 없습니다.", ephemeral: true });
      return;
    }
    session.status = "claimed";
    session.claimedBy = interaction.user.id;
    StorageManager.saveGuildData(data);

    await interaction.reply({
      content: `${EMOJI_STRINGS.CHECK} <@${interaction.user.id}> 님이 이 티켓의 담당자로 배정되었습니다.`,
    });
  }

  public static async closeTicket(interaction: ButtonInteraction): Promise<void> {
    if (!interaction.guild || !interaction.channel) return;
    const channel = interaction.channel as TextChannel;
    const data = StorageManager.getGuildData(interaction.guild.id);
    const session = data.ticketSessions.find((s) => s.channelId === channel.id);

    // Generate HTML Transcript
    const messages = await channel.messages.fetch({ limit: 100 }).catch(() => null);
    const sorted = messages ? [...messages.values()].reverse() : [];
    const htmlRows = sorted
      .map(
        (m) =>
          `<div style="margin:8px 0;padding:8px;background:#1e1f22;border-radius:6px;"><strong>${m.author.tag}</strong> <span style="color:#888;font-size:12px;">${m.createdAt.toISOString()}</span><div>${m.content || "(컴포넌트/첨부)"}</div></div>`
      )
      .join("\n");
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Transcript ${channel.name}</title></head><body style="background:#0c0d12;color:#eee;font-family:sans-serif;padding:24px;"><h2>#${channel.name} Transcript</h2>${htmlRows}</body></html>`;
    const transcriptFile = new AttachmentBuilder(Buffer.from(html, "utf-8"), {
      name: `transcript-${channel.name}.html`,
    });

    if (session) {
      session.status = "closed";
      session.closedAt = new Date().toISOString();
      StorageManager.saveGuildData(data);
    }

    const logChId = data.tickets.logChannelId || data.logging?.channels?.ticket;
    if (logChId) {
      const logCh = (await interaction.guild.channels.fetch(logChId).catch(() => null)) as TextChannel | null;
      if (logCh && logCh.isTextBased()) {
        await logCh
          .send({
            content: `티켓 \`#${channel.name}\` 종료 (처리: <@${interaction.user.id}>)`,
            files: [transcriptFile],
          })
          .catch(() => {});
      }
    }

    await interaction.reply({ content: "5초 후 티켓 채널이 종료 및 삭제됩니다." });
    setTimeout(async () => {
      await channel.delete(`티켓 종료: ${interaction.user.tag}`).catch(() => {});
    }, 5000);
  }
}
