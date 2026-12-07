import dotenv from "dotenv";
dotenv.config();

import {
  Events,
  Collection,
  TextChannel,
  Message,
  PartialMessage,
  GuildMember,
} from "discord.js";
import { createDiscordClient, getAllCommands, registerCommands } from "./client.js";
import { handleInteraction } from "./interactions/dispatcher.js";
import { StorageManager } from "./database/storage.js";
import { UserManager } from "./database/users.js";
import { ComponentsV2Builder } from "./components-v2/builder.js";
import { LogService } from "./services/logging.js";
import { MediaService } from "./services/media.js";
import { EMOJI_STRINGS } from "./constants/emojis.js";

const client = createDiscordClient();
const commands = new Collection<string, any>();
const recentJoins = new Map<string, number[]>(); // guildId -> timestamps
const tempVoiceChannels = new Set<string>(); // temporary voice hub channels

for (const cmd of getAllCommands()) {
  commands.set(cmd.data.name, cmd);
}

const SHORT_PHISHING_DOMAINS = ["bit.ly", "grabify.link", "iplogger.org", "tinyurl.com", "discord-nitro", "free-nitro"];

const SUPPORT_GUILD_ID = "1569310289013379174";
const SUPPORT_TRIGGER_ROLE_IDS = ["1569350942455767172", "1579457577190957206"];
const SUPPORT_GRANT_ROLE_ID = "1579457736003952800";

async function syncSupportComboRole(member: GuildMember): Promise<void> {
  if (member.guild.id !== SUPPORT_GUILD_ID) return;
  const hasTrigger = SUPPORT_TRIGGER_ROLE_IDS.some((id) => member.roles.cache.has(id));
  if (hasTrigger && !member.roles.cache.has(SUPPORT_GRANT_ROLE_ID)) {
    await member.roles.add(SUPPORT_GRANT_ROLE_ID, "서포트 서버 지정 역할 보유 자동 지급").catch(() => {});
  }
}

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`[Sora] Logged in as ${readyClient.user.tag}`);

  try {
    await StorageManager.initialize();
    await UserManager.initialize();
  } catch (err) {
    console.error("[Sora] Failed to initialize Supabase PostgreSQL storage:", err);
  }

  const token = process.env.DISCORD_TOKEN;
  const clientId = process.env.DISCORD_CLIENT_ID || readyClient.user.id;
  const guildId = process.env.DISCORD_GUILD_ID;

  if (token && clientId) {
    try {
      await registerCommands(token, clientId, guildId);
    } catch (err) {
      console.error("[Sora] Failed to register slash commands:", err);
    }
  }

  // Sync support server combo role for existing members on startup
  const supportGuild = readyClient.guilds.cache.get(SUPPORT_GUILD_ID);
  if (supportGuild) {
    supportGuild.members
      .fetch()
      .then(async (members) => {
        for (const m of members.values()) {
          await syncSupportComboRole(m);
        }
      })
      .catch(() => {});
  }

  // Periodic Scheduler (60s): Auto-messages + Voice Active Mic XP
  setInterval(async () => {
    for (const [gId, guild] of readyClient.guilds.cache) {
      try {
        const data = StorageManager.getGuildData(gId);
        const now = Date.now();

        // 1. Auto-messages
        for (const msgConfig of data.autoMessages) {
          if (!msgConfig.enabled) continue;
          const lastSent = msgConfig.lastSentAt ? new Date(msgConfig.lastSentAt).getTime() : 0;
          const intervalMs = msgConfig.intervalMinutes * 60 * 1000;
          if (now - lastSent >= intervalMs) {
            const channel = (await guild.channels.fetch(msgConfig.channelId).catch(() => null)) as TextChannel;
            if (channel && channel.isTextBased()) {
              const container = ComponentsV2Builder.container(
                [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.KCS} 서버 정기 안내\n\n${msgConfig.content}`)],
                0x5865f2
              );
              await channel.send(ComponentsV2Builder.formatMessage(container)).catch(() => {});
              msgConfig.lastSentAt = new Date().toISOString();
              StorageManager.saveGuildData(data);
            }
          }
        }

        // 1.5 Scheduled One-Shot Announcements
        if (data.scheduledAnnouncements && data.scheduledAnnouncements.length > 0) {
          let schedChanged = false;
          for (const ann of data.scheduledAnnouncements) {
            if (!ann.sent && now >= new Date(ann.sendAt).getTime()) {
              const ch = (await guild.channels.fetch(ann.channelId).catch(() => null)) as TextChannel | null;
              if (ch && ch.isTextBased()) {
                const container = ComponentsV2Builder.container(
                  [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.KCS} ${ann.title}\n\n${ann.content}`)],
                  0x5865f2
                );
                await ch.send(ComponentsV2Builder.formatMessage(container)).catch(() => {});
              }
              ann.sent = true;
              schedChanged = true;
            }
          }
          if (schedChanged) StorageManager.saveGuildData(data);
        }

        // 2. Voice Active Mic XP
        if (data.leveling?.enabled) {
          let xpChanged = false;
          for (const [, vs] of guild.voiceStates.cache) {
            if (!vs.channelId || vs.member?.user.bot) continue;
            if (vs.selfMute || vs.serverMute || vs.selfDeaf || vs.serverDeaf) continue;
            const uid = vs.id;
            const rec = data.points[uid] || {
              guildId: gId,
              userId: uid,
              points: 0,
              xp: 0,
              level: 1,
              messageCount: 0,
              voiceMinutes: 0,
              attendanceStreak: 0,
              inventory: [],
            };
            const mult = vs.member?.premiumSince ? data.leveling.boosterMultiplier : 1;
            rec.xp = (rec.xp || 0) + Math.round(10 * mult);
            rec.voiceMinutes = (rec.voiceMinutes || 0) + 1;
            const need = (rec.level || 1) * 100;
            if (rec.xp >= need) {
              rec.xp -= need;
              rec.level = (rec.level || 1) + 1;
            }
            data.points[uid] = rec;
            xpChanged = true;
          }
          if (xpChanged) StorageManager.saveGuildData(data);
        }
      } catch (err) {
        console.error(`[Sora] Scheduler error for guild ${gId}:`, err);
      }
    }
  }, 60 * 1000);
});

// ==================== MESSAGE EVENTS: LEVELING XP, ANTI-RAID, AFFINITY, LOGS ====================
client.on(Events.MessageCreate, async (message: Message) => {
  if (!message.guild || message.author.bot) return;
  const guild = message.guild;
  const data = StorageManager.getGuildData(guild.id);

  // 1. Anti-Raid Content Filters (Short URL/Phishing + Regex Blacklist)
  if (data.antiRaid?.enabled) {
    const lower = message.content.toLowerCase();
    const hitPhish = data.antiRaid.blockShortUrls && SHORT_PHISHING_DOMAINS.some((d) => lower.includes(d));
    const hitInvite = data.antiRaid.blockInvites && /(discord\.gg|discord\.com\/invite)\//i.test(message.content);
    const hitRegex = (data.antiRaid.regexBlacklist || []).some((pattern) => {
      try {
        return new RegExp(pattern, "i").test(message.content);
      } catch {
        return false;
      }
    });

    if (hitPhish || hitInvite || hitRegex) {
      await message.delete().catch(() => {});
      await LogService.sendLog(guild, "moderation", {
        title: "안티레이드 유해 메시지 차단",
        description: `• **작성자:** <@${message.author.id}>\n• **채널:** <#${message.channelId}>\n• **유형:** ${hitPhish ? "단축/피싱 URL" : hitInvite ? "외부 초대링크" : "블랙리스트 정규식"}`,
        color: 0xed4245,
      });
      return;
    }
  }

  // 1.5 Banned Words Check
  if (data.bannedWords && data.bannedWords.length > 0 && !message.member?.permissions.has("Administrator")) {
    const lower = message.content.toLowerCase();
    const hitWord = data.bannedWords.find((w) => lower.includes(w.toLowerCase()));
    if (hitWord) {
      await message.delete().catch(() => {});
      if (data.bannedWordAction === "warn") {
        data.warnings.unshift({
          id: `warn_${Date.now()}`,
          guildId: guild.id,
          userId: message.author.id,
          moderatorId: client.user?.id || "sora",
          reason: `금지어 사용 (${hitWord})`,
          createdAt: new Date().toISOString(),
          active: true,
        });
        StorageManager.saveGuildData(data);
      } else if (data.bannedWordAction === "timeout" && message.member?.moderatable) {
        await message.member.timeout(5 * 60 * 1000, `금지어 사용 (${hitWord})`).catch(() => {});
      }
      await LogService.sendLog(guild, "moderation", {
        title: "금지어 자동 차단",
        description: `• **작성자:** <@${message.author.id}>\n• **감지 단어:** \`${hitWord}\`\n• **조치:** \`${data.bannedWordAction || "delete"}\``,
        color: 0xed4245,
      });
      return;
    }
  }

  // 1.8 Auto-Responder Triggers
  if (data.autoResponders && data.autoResponders.length > 0) {
    const msgLower = message.content.trim().toLowerCase();
    for (const ar of data.autoResponders) {
      if (!ar.enabled) continue;
      const kw = ar.keyword.toLowerCase();
      const matched = ar.matchType === "exact" ? msgLower === kw : msgLower.includes(kw);
      if (matched) {
        await message.reply({ content: ar.response, allowedMentions: { repliedUser: false } }).catch(() => {});
        break;
      }
    }
  }

  // 2. Affinity tracking on mentions/replies
  if (message.mentions.users.size > 0) {
    if (!data.affinityCounts) data.affinityCounts = {};
    for (const [targetId, targetUser] of message.mentions.users) {
      if (targetUser.bot || targetId === message.author.id) continue;
      const pair = [message.author.id, targetId].sort().join("_");
      data.affinityCounts[pair] = (data.affinityCounts[pair] || 0) + 1;
    }
  }

  // 3. Leveling XP (smart cooldown + length weighting)
  if (data.leveling?.enabled) {
    const uid = message.author.id;
    const rec = data.points[uid] || {
      guildId: guild.id,
      userId: uid,
      points: 0,
      xp: 0,
      level: 1,
      messageCount: 0,
      voiceMinutes: 0,
      attendanceStreak: 0,
      inventory: [],
    };
    rec.messageCount = (rec.messageCount || 0) + 1;

    const now = Date.now();
    const lastXp = rec.lastXpAt ? new Date(rec.lastXpAt).getTime() : 0;
    const cdMs = (data.leveling.cooldownSeconds || 30) * 1000;

    if (now - lastXp >= cdMs) {
      const lenBonus = Math.min(10, Math.floor(message.content.trim().length / 15));
      const chMult = data.leveling.channelMultipliers?.[message.channelId] ?? 1;
      const boosterMult = message.member?.premiumSince ? data.leveling.boosterMultiplier || 1.5 : 1;
      const gained = Math.round((10 + lenBonus) * chMult * boosterMult);

      rec.xp = (rec.xp || 0) + gained;
      rec.lastXpAt = new Date(now).toISOString();

      const need = (rec.level || 1) * 100;
      if (rec.xp >= need) {
        rec.xp -= need;
        rec.level = (rec.level || 1) + 1;

        // Role rewards
        for (const rr of data.leveling.roleRewards || []) {
          if (rec.level >= rr.level && message.member) {
            await message.member.roles.add(rr.roleId).catch(() => {});
          }
        }

        const gif = MediaService.generateLevelUpGif(message.author.username, rec.level);
        const lvlContainer = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.SORA} 레벨 업!\n<@${uid}> 님이 **Lv.${rec.level}** 에 도달했습니다!`
            ),
            ComponentsV2Builder.mediaGallery([{ url: "attachment://levelup.gif" }]),
          ],
          0x57f287
        );

        const targetChId = data.leveling.announcementChannelId || message.channelId;
        const targetCh = (await guild.channels.fetch(targetChId).catch(() => null)) as TextChannel | null;
        if (targetCh && targetCh.isTextBased()) {
          await targetCh.send(ComponentsV2Builder.formatMessage(lvlContainer, false, [gif])).catch(() => {});
        }

        await LogService.sendLog(guild, "levelUp", {
          title: "멤버 레벨업",
          description: `• **유저:** <@${uid}>\n• **달성 레벨:** Lv.${rec.level}`,
          color: 0x57f287,
        });
      }
    }
    data.points[uid] = rec;
    StorageManager.saveGuildData(data);
  }
});

client.on(Events.MessageDelete, async (message: Message | PartialMessage) => {
  if (!message.guild || message.author?.bot) return;
  const data = StorageManager.getGuildData(message.guild.id);
  const ghostPing = data.antiRaid?.ghostPingLog && (message.mentions?.users?.size || 0) > 0;

  await LogService.sendLog(message.guild, "messageDelete", {
    title: ghostPing ? "메시지 삭제 (고스트 핑 감지!)" : "메시지 삭제",
    description: `• **작성자:** ${message.author ? `<@${message.author.id}>` : "알 수 없음"}\n• **채널:** <#${message.channelId}>\n• **내용:** ${message.content ? message.content.slice(0, 800) : "(내용 없음/임베드)"}`,
    color: ghostPing ? 0xed4245 : 0xf59e0b,
  });
});

client.on(Events.MessageUpdate, async (oldMsg, newMsg) => {
  if (!newMsg.guild || newMsg.author?.bot) return;
  if (oldMsg.content === newMsg.content) return;
  await LogService.sendLog(newMsg.guild, "messageUpdate", {
    title: "메시지 수정",
    description: `• **작성자:** <@${newMsg.author?.id}>\n• **채널:** <#${newMsg.channelId}>\n• **수정 전:** ${oldMsg.content?.slice(0, 400) || "(미캐시)"}\n• **수정 후:** ${newMsg.content?.slice(0, 400) || "(없음)"}`,
    color: 0x5865f2,
  });
});

client.on(Events.MessageBulkDelete, async (messages, channel) => {
  if (!("guild" in channel) || !channel.guild) return;
  await LogService.sendLog(channel.guild, "messageBulkDelete", {
    title: "메시지 일괄 삭제",
    description: `• **채널:** <#${channel.id}>\n• **삭제 건수:** ${messages.size}건`,
    color: 0xed4245,
  });
});

// ==================== MEMBER EVENTS ====================
client.on(Events.GuildMemberAdd, async (member: GuildMember) => {
  try {
    await syncSupportComboRole(member);
    const guild = member.guild;
    const data = StorageManager.getGuildData(guild.id);

    // Anti-raid checks
    if (data.antiRaid?.enabled) {
      const now = Date.now();
      const arr = recentJoins.get(guild.id) || [];
      const windowMs = (data.antiRaid.raidWindowSeconds || 10) * 1000;
      const fresh = arr.filter((t) => now - t < windowMs);
      fresh.push(now);
      recentJoins.set(guild.id, fresh);

      if (fresh.length >= (data.antiRaid.raidJoinThreshold || 5)) {
        await LogService.sendLog(guild, "moderation", {
          title: "대규모 레이드 입장 경보!",
          description: `최근 ${data.antiRaid.raidWindowSeconds}초 내에 **${fresh.length}명**이 동시 입장했습니다.`,
          color: 0xed4245,
        });
      }

      const ageDays = (now - member.user.createdTimestamp) / (1000 * 60 * 60 * 24);
      if (ageDays < (data.antiRaid.minAccountAgeDays || 7)) {
        if (data.antiRaid.quarantineRoleId) {
          await member.roles.add(data.antiRaid.quarantineRoleId).catch(() => {});
        }
        await LogService.sendLog(guild, "moderation", {
          title: "신규 계정 의심 입장 감지",
          description: `• **유저:** <@${member.id}>\n• **계정 생성일:** ${ageDays.toFixed(1)}일 전 (기준: ${data.antiRaid.minAccountAgeDays}일)`,
          color: 0xfee75c,
        });
      }
    }

    // Auto-roles
    for (const rule of data.autoRoles) {
      const match =
        rule.target === "all" ||
        (rule.target === "human" && !member.user.bot) ||
        (rule.target === "bot" && member.user.bot);
      if (match) await member.roles.add(rule.roleId).catch(() => {});
    }

    // Welcome Message
    if (data.welcome.enabled && data.welcome.channelId) {
      const ch = (await guild.channels.fetch(data.welcome.channelId).catch(() => null)) as TextChannel;
      if (ch && ch.isTextBased()) {
        const formatted = data.welcome.messageTemplate
          .replace(/{user}/g, `<@${member.id}>`)
          .replace(/{server}/g, guild.name)
          .replace(/{count}/g, guild.memberCount.toString());
        const wTitle = (data.welcome.embedTitle || "환영합니다!").replace(/{server}/g, guild.name).replace(/{user}/g, member.user.username);
        const wColor = typeof data.welcome.embedColor === "number"
          ? data.welcome.embedColor
          : typeof data.welcome.embedColor === "string" && !Number.isNaN(parseInt(data.welcome.embedColor.replace("#", ""), 16))
            ? parseInt(data.welcome.embedColor.replace("#", ""), 16)
            : 0x57f287;
        const wChildren: any[] = [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SORA} ${wTitle}\n${formatted}`)];
        if (data.welcome.embedImageUrl) {
          wChildren.push({ type: 12, items: [{ media: { url: data.welcome.embedImageUrl } }] });
        }
        const container = ComponentsV2Builder.container(wChildren, wColor);
        await ch.send(ComponentsV2Builder.formatMessage(container)).catch(() => {});
      }
    }

    await LogService.sendLog(guild, "memberJoin", {
      title: "멤버 입장",
      description: `• **유저:** <@${member.id}> (\`${member.user.tag}\`)\n• **계정 생성:** <t:${Math.floor(member.user.createdTimestamp / 1000)}:R>\n• **총 멤버:** ${guild.memberCount}명`,
      color: 0x57f287,
      thumbnailUrl: member.user.displayAvatarURL(),
    });
  } catch (err) {
    console.error("[Sora] GuildMemberAdd error:", err);
  }
});

client.on(Events.GuildMemberRemove, async (member) => {
  try {
    const guild = member.guild;
    const data = StorageManager.getGuildData(guild.id);
    if (data.goodbye.enabled && data.goodbye.channelId) {
      const ch = (await guild.channels.fetch(data.goodbye.channelId).catch(() => null)) as TextChannel;
      if (ch && ch.isTextBased()) {
        const formatted = data.goodbye.messageTemplate
          .replace(/{user}/g, `**${member.user.username}**`)
          .replace(/{server}/g, guild.name)
          .replace(/{count}/g, guild.memberCount.toString());
        const gTitle = (data.goodbye.embedTitle || "퇴장 안내").replace(/{server}/g, guild.name).replace(/{user}/g, member.user.username);
        const gColor = typeof data.goodbye.embedColor === "number"
          ? data.goodbye.embedColor
          : typeof data.goodbye.embedColor === "string" && !Number.isNaN(parseInt(data.goodbye.embedColor.replace("#", ""), 16))
            ? parseInt(data.goodbye.embedColor.replace("#", ""), 16)
            : 0x747f8d;
        const gChildren: any[] = [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.KCS} ${gTitle}\n${formatted}`)];
        if (data.goodbye.embedImageUrl) {
          gChildren.push({ type: 12, items: [{ media: { url: data.goodbye.embedImageUrl } }] });
        }
        const container = ComponentsV2Builder.container(gChildren, gColor);
        await ch.send(ComponentsV2Builder.formatMessage(container)).catch(() => {});
      }
    }

    await LogService.sendLog(guild, "memberLeave", {
      title: "멤버 퇴장",
      description: `• **유저:** ${member.user.tag} (\`${member.id}\`)\n• **남은 멤버:** ${guild.memberCount}명`,
      color: 0x747f8d,
    });
  } catch (err) {
    console.error("[Sora] GuildMemberRemove error:", err);
  }
});

client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
  await syncSupportComboRole(newMember).catch(() => {});
  if (oldMember.nickname !== newMember.nickname) {
    await LogService.sendLog(newMember.guild, "memberUpdate", {
      title: "닉네임 변경",
      description: `• **유저:** <@${newMember.id}>\n• **변경 전:** \`${oldMember.nickname || oldMember.user.username}\`\n• **변경 후:** \`${newMember.nickname || newMember.user.username}\``,
      color: 0x5865f2,
    });
  }
  const addedRoles = newMember.roles.cache.filter((r) => !oldMember.roles.cache.has(r.id));
  const removedRoles = oldMember.roles.cache.filter((r) => !newMember.roles.cache.has(r.id));
  if (addedRoles.size > 0 || removedRoles.size > 0) {
    await LogService.sendLog(newMember.guild, "memberRoleUpdate", {
      title: "멤버 역할 변경",
      description:
        `• **유저:** <@${newMember.id}>` +
        (addedRoles.size > 0 ? `\n• **추가된 역할:** ${addedRoles.map((r) => `<@&${r.id}>`).join(", ")}` : "") +
        (removedRoles.size > 0 ? `\n• **제거된 역할:** ${removedRoles.map((r) => `<@&${r.id}>`).join(", ")}` : ""),
      color: 0x5865f2,
    });
  }
});

// ==================== VOICE, CHANNEL, ROLE, SERVER, INVITE, WEBHOOK LOGS ====================
client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
  const guild = newState.guild;
  if (oldState.channelId !== newState.channelId) {
    const action = !oldState.channelId
      ? `<#${newState.channelId}> 입장`
      : !newState.channelId
      ? `<#${oldState.channelId}> 퇴장`
      : `<#${oldState.channelId}> → <#${newState.channelId}> 이동`;
    await LogService.sendLog(guild, "voiceState", {
      title: "음성 채널 상태 변경",
      description: `• **유저:** <@${newState.id}>\n• **내용:** ${action}`,
      color: 0x38bdf8,
    });

    // Voice Hub auto-create / auto-delete
    const data = StorageManager.getGuildData(guild.id);
    if (data.voiceHub?.enabled && data.voiceHub.lobbyChannelId) {
      if (newState.channelId === data.voiceHub.lobbyChannelId && newState.member) {
        const roomName = (data.voiceHub.nameTemplate || "{user}의 음성방").replace(
          "{user}",
          newState.member.displayName
        );
        const created = await guild.channels
          .create({
            name: roomName,
            type: 2, // GuildVoice
            parent: data.voiceHub.categoryId || newState.channel?.parentId || undefined,
          })
          .catch(() => null);
        if (created) {
          tempVoiceChannels.add(created.id);
          await newState.member.voice.setChannel(created.id).catch(() => {});
        }
      }
      if (oldState.channelId && tempVoiceChannels.has(oldState.channelId)) {
        const oldCh = oldState.channel;
        if (oldCh && oldCh.members.size === 0) {
          tempVoiceChannels.delete(oldCh.id);
          await oldCh.delete("Voice Hub 빈 방 자동 정리").catch(() => {});
        }
      }
    }
  }
});

client.on(Events.ChannelCreate, async (ch) => {
  if (!("guild" in ch) || !ch.guild) return;
  await LogService.sendLog(ch.guild, "channelUpdate", {
    title: "채널 생성",
    description: `• **채널:** <#${ch.id}> (\`${ch.name}\`)`,
    color: 0x57f287,
  });
});

client.on(Events.ChannelDelete, async (ch) => {
  if (!("guild" in ch) || !ch.guild) return;
  await LogService.sendLog(ch.guild, "channelUpdate", {
    title: "채널 삭제",
    description: `• **채널명:** \`#${ch.name}\` (\`${ch.id}\`)`,
    color: 0xed4245,
  });
});

client.on(Events.GuildRoleCreate, async (role) => {
  await LogService.sendLog(role.guild, "roleUpdate", {
    title: "역할 생성",
    description: `• **역할:** <@&${role.id}> (\`${role.name}\`)`,
    color: 0x57f287,
  });
});

client.on(Events.GuildRoleDelete, async (role) => {
  await LogService.sendLog(role.guild, "roleUpdate", {
    title: "역할 삭제",
    description: `• **역할명:** \`${role.name}\` (\`${role.id}\`)`,
    color: 0xed4245,
  });
});

client.on(Events.GuildUpdate, async (oldGuild, newGuild) => {
  if (oldGuild.name !== newGuild.name || oldGuild.premiumTier !== newGuild.premiumTier) {
    await LogService.sendLog(newGuild, "serverUpdate", {
      title: "서버 정보 변경",
      description: `• **이름:** \`${oldGuild.name}\` → \`${newGuild.name}\`\n• **부스트 티어:** ${oldGuild.premiumTier} → ${newGuild.premiumTier}`,
      color: 0x5865f2,
    });
  }
});

client.on(Events.InviteCreate, async (invite) => {
  if (!invite.guild || !("members" in invite.guild)) return;
  await LogService.sendLog(invite.guild as any, "inviteUpdate", {
    title: "초대 링크 생성",
    description: `• **코드:** \`${invite.code}\`\n• **생성자:** ${invite.inviter ? `<@${invite.inviter.id}>` : "알 수 없음"}\n• **채널:** ${invite.channel ? `<#${invite.channel.id}>` : "미지정"}`,
    color: 0x5865f2,
  });
});

client.on(Events.WebhooksUpdate, async (channel) => {
  if (!("guild" in channel) || !channel.guild) return;
  await LogService.sendLog(channel.guild, "webhookUpdate", {
    title: "웹훅 변경 감지",
    description: `• **채널:** <#${channel.id}> 에서 웹훅이 생성/수정/삭제되었습니다.`,
    color: 0xfee75c,
  });
});

client.on(Events.GuildCreate, async (guild) => {
  console.log(`[Sora Global] Joined new server: ${guild.name} (${guild.id})`);
  const data = StorageManager.getGuildData(guild.id);
  StorageManager.saveGuildData(data);
});

// ==================== INTERACTIONS ====================
client.on(Events.InteractionCreate, async (interaction) => {
  try {
    UserManager.touchUser(
      interaction.user.id,
      interaction.guildId || undefined,
      interaction.user.username,
      interaction.user.avatar || undefined
    );
  } catch {}

  if (interaction.isChatInputCommand()) {
    const cmd = commands.get(interaction.commandName);
    if (!cmd) return;

    const start = Date.now();
    let success = true;
    try {
      await cmd.execute(interaction);
    } catch (err) {
      success = false;
      console.error(`[Sora] Error executing /${interaction.commandName}:`, err);
    } finally {
      StorageManager.recordCommandMetric(interaction.commandName, success, Date.now() - start);
    }
  } else {
    await handleInteraction(interaction);
  }
});

const token = process.env.DISCORD_TOKEN;
if (token) {
  client.login(token).catch((err) => {
    console.error("[Sora] Failed to login to Discord Gateway:", err);
  });
} else {
  console.log("[Sora] DISCORD_TOKEN is not set in .env.");
}
