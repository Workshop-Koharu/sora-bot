import {
  ActionRowBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChannelSelectMenuInteraction,
  GuildChannel,
  Interaction,
  ModalBuilder,
  ModalSubmitInteraction,
  PermissionFlagsBits,
  RoleSelectMenuInteraction,
  StringSelectMenuInteraction,
  TextChannel,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { StorageManager } from "../database/storage.js";
import { UserManager } from "../database/users.js";
import { SendwichService } from "../services/sendwich.js";
import { ResendService } from "../services/resend.js";
import { CaptchaService } from "../services/captcha.js";
import { MediaService } from "../services/media.js";
import { PointsService } from "../services/points.js";
import { TicketService } from "../services/tickets.js";
import { LogService, LOG_EVENT_LABELS } from "../services/logging.js";
import { DEVELOPER_ID, EMOJI_STRINGS } from "../constants/emojis.js";
import { updownSessions, typingSessions } from "../commands/games.js";
import { stopwatchSessions } from "../commands/utility.js";
import { blackjackSessions, pollSessions, drawCard, handTotal } from "../commands/community-extra.js";
import { buildServerSettingsPage } from "../commands/server-info.js";
import { buildAutoRoleListContainer, buildAutoMessageListContainer } from "../commands/automation.js";
import { buildWarningListContainer, buildBanListContainer } from "../commands/moderation.js";
import { buildTicketConfigContainer } from "../commands/ticket.js";
import { buildSummaryPayload } from "../commands/summary.js";
import { buildWikiListContainer } from "../commands/wiki.js";
import { buildLoggingConfigContainer } from "../commands/logging.js";
import { LogEventType } from "../types/index.js";

const wizardStates: Map<string, any> = new Map();
const captchaSessions: Map<string, string> = new Map();
const emailSessions: Map<string, { code: string; roleId: string; email: string }> = new Map();

const METHOD_NAMES: Record<string, string> = {
  phone: "전화번호 인증 (Sendwich SMS)",
  email: "이메일 인증 (Resend)",
  button: "버튼 간편 인증",
  captcha: "캡챠 이미지 인증",
};

// All Discord channel permission keys exposed in /채널설정
const CHANNEL_PERM_GROUPS: Array<{ label: string; value: keyof typeof PermissionFlagsBits; desc: string }> = [
  { label: "채널 보기 (ViewChannel)", value: "ViewChannel", desc: "채널 열람 권한" },
  { label: "메시지 보내기 (SendMessages)", value: "SendMessages", desc: "텍스트 메시지 전송" },
  { label: "스레드에서 메시지 보내기", value: "SendMessagesInThreads", desc: "스레드 내 채팅" },
  { label: "공개 스레드 만들기", value: "CreatePublicThreads", desc: "공개 스레드 생성" },
  { label: "비공개 스레드 만들기", value: "CreatePrivateThreads", desc: "비공개 스레드 생성" },
  { label: "링크 첨부 (EmbedLinks)", value: "EmbedLinks", desc: "URL 미리보기 임베드" },
  { label: "파일 첨부 (AttachFiles)", value: "AttachFiles", desc: "이미지/파일 업로드" },
  { label: "반응 추가하기 (AddReactions)", value: "AddReactions", desc: "이모지 반응 추가" },
  { label: "외부 이모지 사용", value: "UseExternalEmojis", desc: "타 서버 이모지 사용" },
  { label: "외부 스티커 사용", value: "UseExternalStickers", desc: "타 서버 스티커 사용" },
  { label: "모두 멘션하기 (@everyone)", value: "MentionEveryone", desc: "전체/역할 멘션" },
  { label: "메시지 관리 (ManageMessages)", value: "ManageMessages", desc: "타인 메시지 삭제/고정" },
  { label: "스레드 관리 (ManageThreads)", value: "ManageThreads", desc: "스레드 삭제/잠금" },
  { label: "메시지 기록 보기", value: "ReadMessageHistory", desc: "이전 대화 내역 열람" },
  { label: "TTS 메시지 전송", value: "SendTTSMessages", desc: "음성 읽기 메시지" },
  { label: "슬래시 명령어 사용", value: "UseApplicationCommands", desc: "봇 명령어 실행" },
  { label: "채널 관리 (ManageChannels)", value: "ManageChannels", desc: "채널 이름/설정 편집" },
  { label: "권한 관리 (ManageRoles)", value: "ManageRoles", desc: "채널 권한 오버라이드 편집" },
  { label: "웹훅 관리 (ManageWebhooks)", value: "ManageWebhooks", desc: "웹훅 생성/삭제" },
  { label: "음성 연결 (Connect)", value: "Connect", desc: "음성 채널 입장" },
  { label: "말하기 (Speak)", value: "Speak", desc: "음성 채널 발화" },
  { label: "화면 공유 (Stream)", value: "Stream", desc: "영상/화면 송출" },
  { label: "멤버 음소거 (MuteMembers)", value: "MuteMembers", desc: "타인 마이크 음소거" },
  { label: "멤버 소리 끄기 (DeafenMembers)", value: "DeafenMembers", desc: "타인 스피커 차단" },
  { label: "멤버 이동 (MoveMembers)", value: "MoveMembers", desc: "음성 채널 이동" },
];

export async function handleInteraction(interaction: Interaction) {
  try {
    if (interaction.isButton()) {
      await handleButton(interaction);
    } else if (interaction.isStringSelectMenu()) {
      await handleStringSelect(interaction);
    } else if (interaction.isChannelSelectMenu()) {
      await handleChannelSelect(interaction);
    } else if (interaction.isRoleSelectMenu()) {
      await handleRoleSelect(interaction);
    } else if (interaction.isModalSubmit()) {
      await handleModalSubmit(interaction);
    }
  } catch (err: any) {
    console.error("[Sora Dispatcher] Interaction error:", err);
    if (interaction.isRepliable()) {
      const msg = `작업 처리 중 오류가 발생했습니다: ${err.message}`;
      if (interaction.replied || interaction.deferred) {
        await interaction.followUp({ content: msg, ephemeral: true }).catch(() => {});
      } else {
        await interaction.reply({ content: msg, ephemeral: true }).catch(() => {});
      }
    }
  }
}

async function checkDuplicateRoleBlock(guild: any, userId: string, method: string): Promise<{ blocked: boolean; reason?: string; roleId?: string }> {
  const data = StorageManager.getGuildData(guild.id);
  const roleId = data.verification.roleMappings?.[method];
  if (!roleId) {
    return { blocked: true, reason: `\`${METHOD_NAMES[method] || method}\` 에 매핑된 역할이 설정되어 있지 않습니다.` };
  }

  const member = await guild.members.fetch(userId).catch(() => null);
  if (member && member.roles.cache.has(roleId)) {
    return {
      blocked: true,
      reason: `이미 해당 인증이 지급하는 역할(<@&${roleId}>)을 보유하고 있습니다.\n동일한 역할을 지급하는 인증 수단은 중복으로 진행할 수 없습니다.`,
    };
  }

  // Also check if user already verified another method that grants the exact same roleId
  const alreadySameRole = data.verificationSessions.some(
    (s) => s.userId === userId && s.status === "verified" && s.roleId === roleId && s.method !== method
  );
  if (alreadySameRole) {
    return {
      blocked: true,
      reason: `같은 역할(<@&${roleId}>)을 지급하는 다른 인증을 이미 완료하셨습니다. (동일 역할 중복 인증 불가)`,
    };
  }

  return { blocked: false, roleId };
}

async function handleButton(interaction: ButtonInteraction) {
  const { customId, guild, user } = interaction;
  if (!guild) return;

  // Cancel action
  if (customId === "cancel_action" || customId === "verify_wizard_cancel") {
    wizardStates.delete(`${guild.id}_${user.id}`);
    const container = ComponentsV2Builder.container(
      [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.CANCEL} 작업 취소됨\n진행 중이던 작업이 취소되었습니다.`)],
      0x747f8d
    );
    await interaction.update(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  // ==================== VERIFICATION WIZARD (/인증구성) ====================
  if (customId === "verify_wizard_disable") {
    const data = StorageManager.getGuildData(guild.id);
    data.verification.enabled = false;
    data.verification.methods = [];
    data.verification.roleMappings = {};
    data.verification.updatedAt = new Date().toISOString();
    StorageManager.saveGuildData(data);
    StorageManager.recordOperation(guild.id, "verification_disable", user.id, "인증 시스템 비활성화");

    const container = ComponentsV2Builder.container(
      [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.TRASH} 인증 시스템 비활성화 완료\n기존 인증 구성이 초기화되었습니다.`)],
      0xed4245
    );
    await interaction.update(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  if (customId === "verify_wizard_step1_next") {
    const key = `${guild.id}_${user.id}`;
    const existing = StorageManager.getGuildData(guild.id).verification;
    let state = wizardStates.get(key);
    if (!state && existing.methods.length > 0) {
      state = { methods: [...existing.methods], channelId: existing.channelId, roleMappings: { ...existing.roleMappings } };
      wizardStates.set(key, state);
    }
    if (!state || !state.methods || state.methods.length === 0) {
      await interaction.reply({ content: "하나 이상의 인증 수단을 먼저 선택해 주세요.", ephemeral: true });
      return;
    }

    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.SORA} 인증 시스템 구성 마법사 [2/3]\n• **선택된 수단:** ${state.methods.map((m: string) => METHOD_NAMES[m] || m).join(", ")}\n• **현재 채널:** ${state.channelId ? `<#${state.channelId}>` : "미선택"}\n\n**인증 임베드 메시지를 전송할 채널을 선택하세요.**`
        ),
        ComponentsV2Builder.separator(true, 1),
        ComponentsV2Builder.actionRow(ComponentsV2Builder.channelSelect("verify_wizard_channel", "인증 패널을 전송할 채널 선택")),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.emojiButton("PREV", "verify_wizard_step2_prev"),
          ComponentsV2Builder.emojiButton("NEXT", "verify_wizard_step2_next"),
          ComponentsV2Builder.emojiButton("CANCEL", "verify_wizard_cancel")
        ),
      ],
      0x5865f2
    );
    await interaction.update(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  if (customId === "verify_wizard_step2_prev") {
    const state = wizardStates.get(`${guild.id}_${user.id}`) || { methods: [] };
    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SORA} 인증 시스템 구성 마법사 [1/3]\n**적용할 인증 수단을 선택하세요.** (복수 선택 가능)`),
        ComponentsV2Builder.separator(true, 1),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.stringSelect(
            "verify_wizard_methods",
            [
              { label: "전화번호 인증 (Sendwich SMS)", value: "phone", default: state.methods?.includes("phone") },
              { label: "이메일 인증 (Resend)", value: "email", default: state.methods?.includes("email") },
              { label: "버튼 간편 인증", value: "button", default: state.methods?.includes("button") },
              { label: "캡챠 이미지 인증", value: "captcha", default: state.methods?.includes("captcha") },
            ],
            "인증 수단 선택",
            1,
            4
          )
        ),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.emojiButton("NEXT", "verify_wizard_step1_next"),
          ComponentsV2Builder.emojiButton("CANCEL", "verify_wizard_cancel")
        ),
      ],
      0x5865f2
    );
    await interaction.update(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  if (customId === "verify_wizard_step2_next") {
    const state = wizardStates.get(`${guild.id}_${user.id}`);
    if (!state || !state.channelId) {
      await interaction.reply({ content: "인증 패널을 전송할 채널을 먼저 선택해 주세요.", ephemeral: true });
      return;
    }
    if (!state.roleMappings) state.roleMappings = {};

    // Build up to 4 RoleSelect rows — one for each selected method!
    const roleRows = state.methods.map((m: string) =>
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.roleSelect(
          `verify_wizard_role_${m}`,
          `[${METHOD_NAMES[m] || m}] 성공 시 지급할 역할 선택`
        )
      )
    );

    const mappingSummary = state.methods
      .map((m: string) => `• **${METHOD_NAMES[m] || m}:** ${state.roleMappings[m] ? `<@&${state.roleMappings[m]}>` : "미선택"}`)
      .join("\n");

    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.SORA} 인증 시스템 구성 마법사 [3/3]\n각 인증 수단 성공 시 지급할 역할을 개별 선택하세요.\n\n${mappingSummary}`
        ),
        ComponentsV2Builder.separator(true, 1),
        ...roleRows,
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.emojiButton("PREV", "verify_wizard_step3_prev"),
          ComponentsV2Builder.emojiButton("CHECK", "verify_wizard_complete", { style: ButtonStyle.Success }),
          ComponentsV2Builder.emojiButton("CANCEL", "verify_wizard_cancel")
        ),
      ],
      0x5865f2
    );
    await interaction.update(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  if (customId === "verify_wizard_step3_prev") {
    const state = wizardStates.get(`${guild.id}_${user.id}`) || {};
    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SORA} 인증 시스템 구성 마법사 [2/3]\n**인증 임베드 채널을 선택하세요.**`),
        ComponentsV2Builder.separator(true, 1),
        ComponentsV2Builder.actionRow(ComponentsV2Builder.channelSelect("verify_wizard_channel", "인증 채널 선택")),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.emojiButton("PREV", "verify_wizard_step2_prev"),
          ComponentsV2Builder.emojiButton("NEXT", "verify_wizard_step2_next"),
          ComponentsV2Builder.emojiButton("CANCEL", "verify_wizard_cancel")
        ),
      ],
      0x5865f2
    );
    await interaction.update(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  if (customId === "verify_wizard_complete") {
    const state = wizardStates.get(`${guild.id}_${user.id}`);
    if (!state || !state.channelId || !state.methods?.length) {
      await interaction.reply({ content: "설정 정보가 불완전합니다. 다시 시도해 주세요.", ephemeral: true });
      return;
    }

    const missingRoles = state.methods.filter((m: string) => !state.roleMappings?.[m]);
    if (missingRoles.length > 0) {
      await interaction.reply({
        content: `역할이 지정되지 않은 수단이 있습니다: ${missingRoles.map((m: string) => METHOD_NAMES[m] || m).join(", ")}`,
        ephemeral: true,
      });
      return;
    }

    const data = StorageManager.getGuildData(guild.id);
    const prevVerify = data.verification || ({} as any);
    data.verification = {
      ...prevVerify,
      enabled: true,
      channelId: state.channelId,
      methods: state.methods,
      roleMappings: state.roleMappings,
      updatedAt: new Date().toISOString(),
    };
    StorageManager.saveGuildData(data);
    StorageManager.recordOperation(guild.id, "verification_setup", user.id, `인증 구성 완료 (${state.methods.join(", ")})`, state.channelId);
    wizardStates.delete(`${guild.id}_${user.id}`);

    const parseColor = (c?: string | number, fallback = 0x5865f2): number => {
      if (typeof c === "number" && Number.isFinite(c)) return c;
      if (typeof c === "string") {
        const parsed = parseInt(c.replace("#", "").trim(), 16);
        if (!Number.isNaN(parsed)) return parsed;
      }
      return fallback;
    };

    const targetChannel = (await guild.channels.fetch(state.channelId).catch(() => null)) as TextChannel | null;
    if (targetChannel && targetChannel.isTextBased()) {
      const buttons = [];
      if (state.methods.includes("phone")) buttons.push(ComponentsV2Builder.button("📱 휴대폰 인증 (Sendwich)", "user_verify_phone", ButtonStyle.Secondary));
      if (state.methods.includes("email")) buttons.push(ComponentsV2Builder.button("✉️ 이메일 인증", "user_verify_email", ButtonStyle.Secondary));
      if (state.methods.includes("button")) buttons.push(ComponentsV2Builder.button("✅ 간편 인증", "user_verify_button", ButtonStyle.Secondary));
      if (state.methods.includes("captcha")) buttons.push(ComponentsV2Builder.button("🔐 캡챠 인증", "user_verify_captcha", ButtonStyle.Secondary));

      const roleSummary = state.methods
        .map((m: string) => `• **${METHOD_NAMES[m] || m}** → <@&${state.roleMappings[m]}>`)
        .join("\n");

      const firstMappedRole = state.methods.map((m: string) => state.roleMappings[m]).find(Boolean);
      const roleMention = firstMappedRole ? `<@&${firstMappedRole}>` : "@유저";

      const vCfg = data.verification;
      const vTitle = (vCfg.embedTitle || `{server} 서버 공식 멤버 인증`).replace(/{server}/g, guild.name);
      const vDesc = (
        vCfg.embedDescription ||
        "서버의 원활한 이용과 보안을 위해 인증을 완료해 주세요.\n아래 인증 수단 중 하나를 선택하여 진행하시면 인증 역할({role})이 자동 부여됩니다."
      )
        .replace(/{server}/g, guild.name)
        .replace(/{role}/g, roleMention);
      const vFooter = vCfg.embedFooter ? `\n\n> ${vCfg.embedFooter}` : "";
      const vRoleBlock = vCfg.showRoleSummary === true ? `\n\n${roleSummary}` : "";

      const panelChildren: any[] = [
        ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SORA} ${vTitle}\n${vDesc}${vRoleBlock}${vFooter}`),
      ];
      if (vCfg.embedImageUrl) {
        panelChildren.push({ type: 12, items: [{ media: { url: vCfg.embedImageUrl } }] });
      }
      panelChildren.push(ComponentsV2Builder.separator(true, 1));
      panelChildren.push(ComponentsV2Builder.actionRow(...buttons));

      const publicPanel = ComponentsV2Builder.container(
        panelChildren,
        parseColor(vCfg.embedColor, 0x5865f2)
      );
      const sentMsg = await targetChannel.send(ComponentsV2Builder.formatMessage(publicPanel));
      if (sentMsg?.id) {
        data.verification.messageId = sentMsg.id;
        StorageManager.saveGuildData(data);
      }
    }

    const done = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.CHECK} 인증 시스템 구성 및 패널 전송 완료\n• **게시 채널:** <#${state.channelId}>\n• **적용 수단:** ${state.methods.map((m: string) => `${METHOD_NAMES[m]}(<@&${state.roleMappings[m]}>)`).join(", ")}`
        ),
      ],
      0x57f287
    );
    await interaction.update(ComponentsV2Builder.formatMessage(done, true));
    return;
  }

  // ==================== USER-SIDE VERIFICATION ====================
  if (customId === "user_verify_button") {
    const check = await checkDuplicateRoleBlock(guild, user.id, "button");
    if (check.blocked || !check.roleId) {
      await interaction.reply({ content: check.reason || "인증 불가", ephemeral: true });
      return;
    }
    const member = await guild.members.fetch(user.id);
    await member.roles.add(check.roleId);

    const data = StorageManager.getGuildData(guild.id);
    data.verificationSessions.push({
      id: `btn_${Date.now()}`,
      guildId: guild.id,
      userId: user.id,
      method: "button",
      status: "verified",
      roleId: check.roleId,
      createdAt: new Date().toISOString(),
      expiresAt: new Date().toISOString(),
    });
    StorageManager.saveGuildData(data);
    UserManager.recordVerification(user.id, "button");

    await LogService.sendLog(guild, "verification", {
      title: "간편 인증 완료",
      description: `• **유저:** <@${user.id}>\n• **지급 역할:** <@&${check.roleId}>`,
      color: 0x57f287,
    });

    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.CHECK} 간편 인증 완료\n<@${user.id}> 님에게 <@&${check.roleId}> 역할이 지급되었습니다.\n\n> Sora 이용 시 [개인정보처리방침](https://sora.koharu.live/policy) 및 [이용약관](https://sora.koharu.live/terms)에 동의하신 것으로 간주합니다.`
        ),
      ],
      0x57f287
    );
    await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  if (customId === "user_verify_captcha") {
    const check = await checkDuplicateRoleBlock(guild, user.id, "captcha");
    if (check.blocked || !check.roleId) {
      await interaction.reply({ content: check.reason || "인증 불가", ephemeral: true });
      return;
    }

    const challenge = CaptchaService.generate();
    captchaSessions.set(`${guild.id}_${user.id}`, challenge.code);
    const captchaPng = await MediaService.generateCaptchaPng(challenge.code);

    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.SORA} 캡챠 보안 인증\n아래 이미지에 표시된 6자리 영문/숫자 코드를 확인한 뒤 **[코드 입력]** 버튼을 눌러 제출하세요.\n\n> Sora 이용 시 [개인정보처리방침](https://sora.koharu.live/policy)에 동의하신 것으로 간주합니다.`
        ),
        ComponentsV2Builder.mediaGallery([{ url: "attachment://captcha.png" }]),
        ComponentsV2Builder.separator(true, 1),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.button("코드 입력", "captcha_submit_modal_btn", ButtonStyle.Primary),
          ComponentsV2Builder.emojiButton("CANCEL", "cancel_action")
        ),
      ],
      0x5865f2
    );
    await interaction.reply(ComponentsV2Builder.formatMessage(container, true, [captchaPng]));
    return;
  }

  if (customId === "captcha_submit_modal_btn") {
    const modal = new ModalBuilder()
      .setCustomId("modal_captcha_answer")
      .setTitle("캡챠 코드 입력")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("captcha_input")
            .setLabel("이미지에 표시된 6자리 코드")
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(6)
        )
      );
    await interaction.showModal(modal);
    return;
  }

  // Phone verification: FIRST show Phone Privacy Policy & Terms consent
  if (customId === "user_verify_phone") {
    const check = await checkDuplicateRoleBlock(guild, user.id, "phone");
    if (check.blocked) {
      await interaction.reply({ content: check.reason || "인증 불가", ephemeral: true });
      return;
    }

    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.EXCLAMATION} 휴대폰 본인인증 개인정보처리방침 및 약관 동의\n\n` +
            `• **수집 항목:** 휴대전화 번호(E.164), 통신사 구분, 인증 시도 ID (Sendwich API)\n` +
            `• **이용 목적:** 1인 1계정 본인 확인 및 부정이용(다계정/레이드) 방지\n` +
            `• **보유 기간:** 관련 법령 및 서버 보안 감사 기간 종료 시 즉시 파기\n` +
            `• **동의 거부 권리:** 동의를 거부할 수 있으나, 휴대폰 인증 기반 서버 입장이 제한됩니다.\n\n` +
            `전체 전문: https://sora.koharu.live/policy\n동의하시면 아래 **[동의 및 문자 인증 시작]** 버튼을 눌러 주세요.`
        ),
        ComponentsV2Builder.separator(true, 1),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.button("동의 및 문자 인증 시작", "user_verify_phone_consent", ButtonStyle.Success),
          ComponentsV2Builder.linkButton("약관 전문 보기", "https://sora.koharu.live/policy"),
          ComponentsV2Builder.emojiButton("CANCEL", "cancel_action")
        ),
      ],
      0x5865f2
    );
    await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  if (customId === "user_verify_phone_consent") {
    const check = await checkDuplicateRoleBlock(guild, user.id, "phone");
    if (check.blocked || !check.roleId) {
      await interaction.update(
        ComponentsV2Builder.formatMessage(
          ComponentsV2Builder.container([ComponentsV2Builder.text(check.reason || "인증 불가")], 0xed4245),
          true
        )
      );
      return;
    }

    await interaction.deferUpdate();
    const clientRef = `${guild.id}:${user.id}:${Date.now()}`;
    const swRes = await SendwichService.createVerification(clientRef);

    const data = StorageManager.getGuildData(guild.id);
    data.verificationSessions.push({
      id: swRes.id,
      guildId: guild.id,
      userId: user.id,
      method: "phone",
      status: "pending",
      roleId: check.roleId,
      destination: swRes.destination,
      smsText: swRes.sms_text,
      createdAt: new Date().toISOString(),
      expiresAt: swRes.expires_at,
    });
    StorageManager.saveGuildData(data);

    const expUnix = Math.floor(new Date(swRes.expires_at).getTime() / 1000);
    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.SORA} Sendwich 휴대폰 인증 진행 안내\n` +
            `본인 명의 휴대폰에서 아래 번호로 인증 문자를 그대로 발송한 뒤 **[인증 확인]**을 눌러 주세요.\n\n` +
            `• **받는 번호 (destination):** \`${swRes.destination}\`\n` +
            `• **인증 문자 (sms_text):** \`${swRes.sms_text}\`\n` +
            `• **만료 시각:** <t:${expUnix}:R>\n\n` +
            `> 타인에게 인증 문자를 공유하지 마세요. 문자 발송 요금이 부과될 수 있습니다.`
        ),
        ComponentsV2Builder.separator(true, 1),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.button("인증 확인", `sw_check_${swRes.id}`, ButtonStyle.Success),
          ComponentsV2Builder.button("인증 취소", `sw_cancel_${swRes.id}`, ButtonStyle.Danger)
        ),
      ],
      0x5865f2
    );
    await interaction.editReply(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  if (customId.startsWith("sw_check_")) {
    const vrfId = customId.replace("sw_check_", "");
    const data = StorageManager.getGuildData(guild.id);
    const session = data.verificationSessions.find((s) => s.id === vrfId && s.userId === user.id);
    if (!session) {
      await interaction.reply({ content: "해당 인증 시도를 찾을 수 없습니다.", ephemeral: true });
      return;
    }

    const res = await SendwichService.getVerification(vrfId);
    if (res.status === "verified") {
      session.status = "verified";
      StorageManager.saveGuildData(data);
      const member = await guild.members.fetch(user.id);
      await member.roles.add(session.roleId);
      UserManager.recordVerification(user.id, "phone", res.phone || undefined);

      await LogService.sendLog(guild, "verification", {
        title: "Sendwich 휴대폰 인증 완료",
        description: `• **유저:** <@${user.id}>\n• **통신사:** ${res.carrier || "확인됨"}\n• **지급 역할:** <@&${session.roleId}>`,
        color: 0x57f287,
      });

      const done = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.CHECK} 휴대폰 인증 완료!\n<@${user.id}> 님의 본인 인증이 확인되어 <@&${session.roleId}> 역할이 지급되었습니다.`
          ),
        ],
        0x57f287
      );
      await interaction.update(ComponentsV2Builder.formatMessage(done, true));
    } else if (res.status === "pending") {
      await interaction.reply({
        content: "아직 문자 수신이 확인되지 않았습니다. 문자를 발송하신 후 몇 초 뒤에 다시 [인증 확인]을 눌러 주세요.",
        ephemeral: true,
      });
    } else {
      session.status = res.status;
      StorageManager.saveGuildData(data);
      await interaction.reply({ content: `인증이 만료되었거나 취소되었습니다. (상태: ${res.status})`, ephemeral: true });
    }
    return;
  }

  if (customId.startsWith("sw_cancel_")) {
    const vrfId = customId.replace("sw_cancel_", "");
    await SendwichService.cancelVerification(vrfId).catch(() => {});
    const data = StorageManager.getGuildData(guild.id);
    const session = data.verificationSessions.find((s) => s.id === vrfId);
    if (session) {
      session.status = "cancelled";
      StorageManager.saveGuildData(data);
    }
    const container = ComponentsV2Builder.container(
      [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.CANCEL} 휴대폰 인증 취소됨\n진행 중이던 인증 요청이 취소되었습니다.`)],
      0x747f8d
    );
    await interaction.update(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  // Email verification: FIRST show Email Privacy Policy & Terms consent
  if (customId === "user_verify_email") {
    const check = await checkDuplicateRoleBlock(guild, user.id, "email");
    if (check.blocked) {
      await interaction.reply({ content: check.reason || "인증 불가", ephemeral: true });
      return;
    }

    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.EXCLAMATION} 이메일 본인인증 개인정보처리방침 및 약관 동의\n\n` +
            `• **수집 항목:** 이메일 주소 (Resend 발송용)\n` +
            `• **이용 목적:** 6자리 보안 코드 발송 및 멤버 본인 확인\n` +
            `• **보유 기간:** 인증 완료 또는 5분 만료 후 안전 관리\n` +
            `• **동의 거부 권리:** 동의를 거부할 수 있으나, 이메일 인증 기반 역할 부여가 제한됩니다.\n\n` +
            `전체 전문: https://sora.koharu.live/policy\n동의하시면 아래 **[동의 및 이메일 입력]** 버튼을 눌러 주세요.`
        ),
        ComponentsV2Builder.separator(true, 1),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.button("동의 및 이메일 입력", "user_verify_email_consent", ButtonStyle.Success),
          ComponentsV2Builder.linkButton("약관 전문 보기", "https://sora.koharu.live/policy"),
          ComponentsV2Builder.emojiButton("CANCEL", "cancel_action")
        ),
      ],
      0x5865f2
    );
    await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  if (customId === "user_verify_email_consent") {
    const modal = new ModalBuilder()
      .setCustomId("modal_email_input")
      .setTitle("이메일 인증 주소 입력")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("email_address")
            .setLabel("인증 코드를 받을 이메일 주소")
            .setPlaceholder("example@domain.com")
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
        )
      );
    await interaction.showModal(modal);
    return;
  }

  if (customId === "email_code_submit_btn") {
    const modal = new ModalBuilder()
      .setCustomId("modal_email_code")
      .setTitle("이메일 6자리 코드 확인")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("email_code")
            .setLabel("이메일로 받은 6자리 숫자")
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(6)
        )
      );
    await interaction.showModal(modal);
    return;
  }

  // ==================== CHANNEL DELETE & CONFIG ====================
  if (customId.startsWith("confirm_channel_delete_")) {
    const channelId = customId.replace("confirm_channel_delete_", "");
    const ch = (await guild.channels.fetch(channelId).catch(() => null)) as GuildChannel | null;
    if (!ch) {
      await interaction.reply({ content: "이미 삭제되었거나 존재하지 않는 채널입니다.", ephemeral: true });
      return;
    }
    const chName = ch.name;
    await ch.delete(`Sora /채널삭제 실행: ${user.tag}`);

    const data = StorageManager.getGuildData(guild.id);
    data.moderationAudit.unshift({
      id: `mod_${Date.now()}`,
      guildId: guild.id,
      type: "channel_delete",
      targetId: channelId,
      moderatorId: user.id,
      reason: chName,
      createdAt: new Date().toISOString(),
    });
    StorageManager.saveGuildData(data);
    StorageManager.recordOperation(guild.id, "channel_delete", user.id, `#${chName} (${channelId}) 삭제`, channelId);

    await LogService.sendLog(guild, "channelUpdate", {
      title: "채널 삭제 완료",
      description: `• **삭제된 채널:** #${chName} (\`${channelId}\`)\n• **실행자:** <@${user.id}>`,
      color: 0xed4245,
    });

    if (interaction.channelId !== channelId) {
      await interaction.update(
        ComponentsV2Builder.formatMessage(
          ComponentsV2Builder.container([ComponentsV2Builder.text(`# ${EMOJI_STRINGS.TRASH} 채널 삭제 완료\n\`#${chName}\` 채널이 영구 삭제되었습니다.`)], 0x57f287),
          true
        )
      );
    }
    return;
  }

  if (customId.startsWith("chcfg_modal_")) {
    const channelId = customId.replace("chcfg_modal_", "");
    const ch = (await guild.channels.fetch(channelId).catch(() => null)) as TextChannel | null;
    const modal = new ModalBuilder()
      .setCustomId(`modal_chcfg_${channelId}`)
      .setTitle("채널 기본 정보 변경")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("ch_name").setLabel("채널 이름").setValue(ch?.name || "").setStyle(TextInputStyle.Short).setRequired(true)
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("ch_topic").setLabel("채널 주제 (설명)").setValue(ch?.topic || "").setStyle(TextInputStyle.Paragraph).setRequired(false)
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("ch_slow").setLabel("느린모드 초 (0~21600)").setValue(String(ch?.rateLimitPerUser ?? 0)).setStyle(TextInputStyle.Short).setRequired(false)
        )
      );
    await interaction.showModal(modal);
    return;
  }

  if (customId.startsWith("chcfg_nsfw_")) {
    const channelId = customId.replace("chcfg_nsfw_", "");
    const ch = (await guild.channels.fetch(channelId).catch(() => null)) as TextChannel | null;
    if (!ch || !("setNSFW" in ch)) {
      await interaction.reply({ content: "NSFW를 설정할 수 있는 채널이 아닙니다.", ephemeral: true });
      return;
    }
    await ch.setNSFW(!ch.nsfw);
    await interaction.reply({ content: `<#${ch.id}> NSFW 설정이 **${!ch.nsfw ? "활성" : "비활성"}**으로 변경되었습니다.`, ephemeral: true });
    return;
  }

  if (customId.startsWith("chcfg_perm_mode_")) {
    // chcfg_perm_mode_{channelId}_{roleId}_{allow|neutral|deny}
    const parts = customId.replace("chcfg_perm_mode_", "").split("_");
    const [channelId, roleId, mode] = parts;
    const key = `chperm_${guild.id}_${user.id}`;
    const selected: string[] = wizardStates.get(key) || [];
    if (selected.length === 0) {
      await interaction.reply({ content: "먼저 위 셀렉트 메뉴에서 변경할 권한 항목들을 선택해 주세요.", ephemeral: true });
      return;
    }

    const ch = (await guild.channels.fetch(channelId).catch(() => null)) as GuildChannel | null;
    if (!ch || !("permissionOverwrites" in ch)) {
      await interaction.reply({ content: "채널을 찾을 수 없습니다.", ephemeral: true });
      return;
    }

    const patch: Record<string, boolean | null> = {};
    for (const permKey of selected) {
      patch[permKey] = mode === "allow" ? true : mode === "deny" ? false : null;
    }
    await ch.permissionOverwrites.edit(roleId, patch);

    await LogService.sendLog(guild, "channelUpdate", {
      title: "채널 권한 수정",
      description: `• **채널:** <#${channelId}>\n• **대상 역할:** <@&${roleId}>\n• **상태:** \`${mode}\`\n• **항목:** ${selected.join(", ")}\n• **담당자:** <@${user.id}>`,
      color: 0x5865f2,
    });

    await interaction.reply({
      content: `<#${channelId}> 에서 <@&${roleId}> 역할의 선택된 권한(${selected.length}개)을 **${mode === "allow" ? "허용" : mode === "deny" ? "거부" : "기본값(상속)"}**으로 적용했습니다.`,
      ephemeral: true,
    });
    return;
  }

  // ==================== SERVER INFO & SETTINGS LIST & SUMMARY & STATS ====================
  if (customId === "server_info_refresh") {
    const guildData = StorageManager.getGuildData(guild.id);
    const owner = await guild.fetchOwner().catch(() => null);
    const nowUnix = Math.floor(Date.now() / 1000);
    const createdUnix = Math.floor(guild.createdTimestamp / 1000);
    const logCount = Object.values(guildData.logging?.channels || {}).filter(Boolean).length;

    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.KCS} ${guild.name} 서버 종합 정보\n• **서버 ID:** \`${guild.id}\`\n• **생성 시각:** <t:${createdUnix}:F>\n• **소유자:** ${owner ? `<@${owner.id}>` : "비공개"} | **멤버:** ${guild.memberCount.toLocaleString()}명\n• **로그 채널:** ${logCount}개 | **갱신 시각:** <t:${nowUnix}:F>`
        ),
        ComponentsV2Builder.separator(true, 1),
        ComponentsV2Builder.actionRow(ComponentsV2Builder.emojiButton("RELOAD", "server_info_refresh")),
      ],
      0x5865f2
    );
    await interaction.update(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  if (customId.startsWith("srvcfg_page_")) {
    const [, , filter, pageStr] = customId.split("_");
    await interaction.update(ComponentsV2Builder.formatMessage(buildServerSettingsPage(guild.id, filter, Number(pageStr)), true));
    return;
  }

  if (customId.startsWith("summary_refresh_")) {
    const days = Number(customId.replace("summary_refresh_", "")) || 1;
    const label = days === 1 ? "일일" : days === 7 ? "주간" : "월간";
    await interaction.update(ComponentsV2Builder.formatMessage(buildSummaryPayload(guild.id, guild.name, guild.memberCount, label, days), true));
    return;
  }

  if (customId.startsWith("summary_detail_")) {
    const parts = customId.replace("summary_detail_", "").split("_");
    const kind = parts[0];
    const days = Number(parts[1]) || 1;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const data = StorageManager.getGuildData(guild.id);

    const lines =
      kind === "mod"
        ? data.moderationAudit
            .filter((m) => new Date(m.createdAt).getTime() >= cutoff)
            .slice(0, 12)
            .map((m) => `• \`${m.type}\` <@${m.targetId}> — ${m.reason || "사유 없음"} (<t:${Math.floor(new Date(m.createdAt).getTime() / 1000)}:R>)`)
        : (data.operationalHistory || [])
            .filter((o) => new Date(o.createdAt).getTime() >= cutoff)
            .slice(0, 12)
            .map((o) => `• \`${o.type}\` ${o.summary} — <@${o.actorId}> (<t:${Math.floor(new Date(o.createdAt).getTime() / 1000)}:R>)`);

    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.SEARCH} 최근 ${days}일 ${kind === "mod" ? "제재" : "운영"} 세부 내역\n\n${lines.length > 0 ? lines.join("\n") : "해당 기간에 기록된 내역이 없습니다."}`
        ),
      ],
      0x5865f2
    );
    await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  if (customId.startsWith("dev_stats_refresh_")) {
    if (user.id !== DEVELOPER_ID) {
      await interaction.reply({ content: "개발자 전용 기능입니다.", ephemeral: true });
      return;
    }
    const [, , , period, criteria] = customId.split("_");
    const metrics = StorageManager.getCommandMetrics();
    const total = metrics.reduce((a, m) => a + m.totalCalls, 0);
    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.SORA} 개발자 전용 명령어 통계 (갱신됨)\n• **기간:** \`${period}\` | **기준:** \`${criteria}\`\n• **누적 호출:** ${total.toLocaleString()}회\n• **갱신 시각:** <t:${Math.floor(Date.now() / 1000)}:F>`
        ),
        ComponentsV2Builder.separator(true, 1),
        ComponentsV2Builder.actionRow(ComponentsV2Builder.emojiButton("RELOAD", `dev_stats_refresh_${period}_${criteria}`)),
      ],
      0x5865f2
    );
    await interaction.update(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  // ==================== AUTOMATION DIFF & LISTS ====================
  if (customId === "welcome_cfg_modal") {
    const data = StorageManager.getGuildData(guild.id);
    const modal = new ModalBuilder()
      .setCustomId("modal_welcome_cfg")
      .setTitle("가입 안내 설정 입력")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("w_enabled").setLabel("활성화 여부 (on 또는 off)").setValue(data.welcome.enabled ? "on" : "off").setStyle(TextInputStyle.Short).setRequired(true)
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("w_template").setLabel("환영 메시지 템플릿 ({user}, {server}, {count})").setValue(data.welcome.messageTemplate).setStyle(TextInputStyle.Paragraph).setRequired(true)
        )
      );
    await interaction.showModal(modal);
    return;
  }

  if (customId === "welcome_cfg_commit") {
    const st = wizardStates.get(`welcome_${guild.id}_${user.id}`);
    if (!st) {
      await interaction.reply({ content: "저장할 변경 내역이 만료되었습니다.", ephemeral: true });
      return;
    }
    const data = StorageManager.getGuildData(guild.id);
    data.welcome.enabled = st.enabled;
    if (st.channelId) data.welcome.channelId = st.channelId;
    data.welcome.messageTemplate = st.template;
    StorageManager.saveGuildData(data);
    StorageManager.recordOperation(guild.id, "welcome_cfg_update", user.id, "가입 안내 설정 저장");
    wizardStates.delete(`welcome_${guild.id}_${user.id}`);

    await interaction.update(
      ComponentsV2Builder.formatMessage(
        ComponentsV2Builder.container([ComponentsV2Builder.text(`# ${EMOJI_STRINGS.CHECK} 가입 안내 설정 DB 반영 완료!`)], 0x57f287),
        true
      )
    );
    return;
  }

  if (customId === "goodbye_cfg_modal") {
    const data = StorageManager.getGuildData(guild.id);
    const modal = new ModalBuilder()
      .setCustomId("modal_goodbye_cfg")
      .setTitle("퇴장 안내 설정 입력")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("g_enabled").setLabel("활성화 여부 (on 또는 off)").setValue(data.goodbye.enabled ? "on" : "off").setStyle(TextInputStyle.Short).setRequired(true)
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("g_template").setLabel("퇴장 메시지 템플릿 ({user}, {server}, {count})").setValue(data.goodbye.messageTemplate).setStyle(TextInputStyle.Paragraph).setRequired(true)
        )
      );
    await interaction.showModal(modal);
    return;
  }

  if (customId === "goodbye_cfg_commit") {
    const st = wizardStates.get(`goodbye_${guild.id}_${user.id}`);
    if (!st) {
      await interaction.reply({ content: "저장할 변경 내역이 만료되었습니다.", ephemeral: true });
      return;
    }
    const data = StorageManager.getGuildData(guild.id);
    data.goodbye.enabled = st.enabled;
    if (st.channelId) data.goodbye.channelId = st.channelId;
    data.goodbye.messageTemplate = st.template;
    StorageManager.saveGuildData(data);
    StorageManager.recordOperation(guild.id, "goodbye_cfg_update", user.id, "퇴장 안내 설정 저장");
    wizardStates.delete(`goodbye_${guild.id}_${user.id}`);

    await interaction.update(
      ComponentsV2Builder.formatMessage(
        ComponentsV2Builder.container([ComponentsV2Builder.text(`# ${EMOJI_STRINGS.CHECK} 퇴장 안내 설정 DB 반영 완료!`)], 0x57f287),
        true
      )
    );
    return;
  }

  if (customId === "autorole_cfg_preview") {
    const st = wizardStates.get(`autorole_${guild.id}_${user.id}`);
    if (!st || !st.roleId) {
      await interaction.reply({ content: "역할을 먼저 선택해 주세요.", ephemeral: true });
      return;
    }
    const target = st.target || "human";
    const data = StorageManager.getGuildData(guild.id);
    const existing = data.autoRoles.find((r) => r.roleId === st.roleId);

    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.SEARCH} 자동 역할 설정 비교 미리보기\n• **역할:** <@&${st.roleId}>\n• **변경 전:** ${existing ? `등록됨 (대상: ${existing.target})` : "미등록"}\n• **변경 후:** 등록 (대상: \`${target}\`)\n\n완료 버튼을 누르면 DB에 저장됩니다.`
        ),
        ComponentsV2Builder.separator(true, 1),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.emojiButton("CHECK", "autorole_cfg_commit", { style: ButtonStyle.Success }),
          ComponentsV2Builder.emojiButton("CANCEL", "cancel_action")
        ),
      ],
      0x5865f2
    );
    await interaction.update(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  if (customId === "autorole_cfg_commit") {
    const st = wizardStates.get(`autorole_${guild.id}_${user.id}`);
    if (!st || !st.roleId) return;
    const role = await guild.roles.fetch(st.roleId).catch(() => null);
    const data = StorageManager.getGuildData(guild.id);
    data.autoRoles = data.autoRoles.filter((r) => r.roleId !== st.roleId);
    data.autoRoles.push({
      id: `ar_${Date.now()}`,
      roleId: st.roleId,
      roleName: role?.name || st.roleId,
      target: st.target || "human",
      createdAt: new Date().toISOString(),
    });
    StorageManager.saveGuildData(data);
    StorageManager.recordOperation(guild.id, "autorole_add", user.id, `자동역할 저장 (<@&${st.roleId}>)`, st.roleId);
    wizardStates.delete(`autorole_${guild.id}_${user.id}`);

    await interaction.update(
      ComponentsV2Builder.formatMessage(
        ComponentsV2Builder.container([ComponentsV2Builder.text(`# ${EMOJI_STRINGS.CHECK} 자동 역할 저장 완료`)], 0x57f287),
        true
      )
    );
    return;
  }

  if (customId.startsWith("autorole_page_")) {
    const [, , filter, pageStr] = customId.split("_");
    await interaction.update(ComponentsV2Builder.formatMessage(buildAutoRoleListContainer(guild.id, filter, Number(pageStr)), true));
    return;
  }

  if (customId.startsWith("confirm_autorole_del_")) {
    const roleId = customId.replace("confirm_autorole_del_", "");
    const data = StorageManager.getGuildData(guild.id);
    data.autoRoles = data.autoRoles.filter((r) => r.roleId !== roleId);
    StorageManager.saveGuildData(data);
    StorageManager.recordOperation(guild.id, "autorole_delete", user.id, `자동역할 삭제 (<@&${roleId}>)`, roleId);
    await interaction.update(
      ComponentsV2Builder.formatMessage(
        ComponentsV2Builder.container([ComponentsV2Builder.text(`# ${EMOJI_STRINGS.TRASH} 자동 역할 삭제 완료\n<@&${roleId}> 규칙이 삭제되었습니다.`)], 0x57f287),
        true
      )
    );
    return;
  }

  if (customId === "automsg_cfg_modal") {
    const modal = new ModalBuilder()
      .setCustomId("modal_automsg_cfg")
      .setTitle("자동 메시지 간격/내용 입력")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("am_interval").setLabel("전송 주기 (분, 최소 10)").setValue("60").setStyle(TextInputStyle.Short).setRequired(true)
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("am_content").setLabel("전송할 메시지 내용").setStyle(TextInputStyle.Paragraph).setRequired(true)
        )
      );
    await interaction.showModal(modal);
    return;
  }

  if (customId === "automsg_cfg_commit") {
    const st = wizardStates.get(`automsg_${guild.id}_${user.id}`);
    if (!st || !st.channelId) {
      await interaction.reply({ content: "채널을 먼저 선택해 주세요.", ephemeral: true });
      return;
    }
    const data = StorageManager.getGuildData(guild.id);
    data.autoMessages.push({
      id: `am_${Date.now()}`,
      channelId: st.channelId,
      intervalMinutes: st.intervalMinutes,
      content: st.content,
      enabled: true,
    });
    StorageManager.saveGuildData(data);
    StorageManager.recordOperation(guild.id, "automessage_add", user.id, `자동메시지 추가 (<#${st.channelId}>)`, st.channelId);
    wizardStates.delete(`automsg_${guild.id}_${user.id}`);

    await interaction.update(
      ComponentsV2Builder.formatMessage(
        ComponentsV2Builder.container([ComponentsV2Builder.text(`# ${EMOJI_STRINGS.CHECK} 자동 메시지 DB 저장 완료`)], 0x57f287),
        true
      )
    );
    return;
  }

  if (customId.startsWith("automsg_page_")) {
    const [, , filter, pageStr] = customId.split("_");
    await interaction.update(ComponentsV2Builder.formatMessage(buildAutoMessageListContainer(guild.id, filter, Number(pageStr)), true));
    return;
  }

  // ==================== MODERATION LISTS ====================
  if (customId.startsWith("warn_page_")) {
    const [, , filter, pageStr] = customId.split("_");
    await interaction.update(ComponentsV2Builder.formatMessage(buildWarningListContainer(guild.id, filter, Number(pageStr)), true));
    return;
  }

  if (customId.startsWith("banlist_page_")) {
    const parts = customId.replace("banlist_page_", "").split("_");
    const filter = decodeURIComponent(parts[0] || "");
    const page = Number(parts[1]) || 1;
    const fetched = await guild.bans.fetch().catch(() => null);
    const bans = fetched ? fetched.map((b) => ({ userId: b.user.id, tag: b.user.tag, reason: b.reason || "사유 없음" })) : [];
    await interaction.update(ComponentsV2Builder.formatMessage(buildBanListContainer(bans, filter, page), true));
    return;
  }

  // ==================== TICKET CONFIG & SESSIONS ====================
  if (customId === "tktcfg_refresh") {
    await interaction.update(ComponentsV2Builder.formatMessage(buildTicketConfigContainer(guild.id), true));
    return;
  }

  if (customId === "tktcfg_modal_options") {
    const data = StorageManager.getGuildData(guild.id);
    const modal = new ModalBuilder()
      .setCustomId("modal_tktcfg_options")
      .setTitle("티켓 세부 옵션 설정")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("t_max").setLabel("유저당 최대 동시 티켓 수").setValue(String(data.tickets.maxOpenPerUser ?? 2)).setStyle(TextInputStyle.Short).setRequired(true)
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("t_autoclose").setLabel("자동 마감 시간 (시간)").setValue(String(data.tickets.autoCloseHours ?? 24)).setStyle(TextInputStyle.Short).setRequired(true)
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("t_welcome").setLabel("티켓 개설 시 자동 인사말").setValue(data.tickets.welcomeMessage || "").setStyle(TextInputStyle.Paragraph).setRequired(true)
        )
      );
    await interaction.showModal(modal);
    return;
  }

  if (customId === "tktcfg_add_category") {
    const modal = new ModalBuilder()
      .setCustomId("modal_tktcfg_category")
      .setTitle("새 문의 유형 추가")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("cat_id").setLabel("영문 식별자 (예: bug)").setStyle(TextInputStyle.Short).setRequired(true)
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("cat_label").setLabel("표시 이름 (예: 버그 제보)").setStyle(TextInputStyle.Short).setRequired(true)
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("cat_desc").setLabel("설명").setStyle(TextInputStyle.Short).setRequired(true)
        )
      );
    await interaction.showModal(modal);
    return;
  }

  if (customId === "tktcfg_toggle_flags") {
    const data = StorageManager.getGuildData(guild.id);
    data.tickets.preOpenModal = !(data.tickets.preOpenModal !== false);
    data.tickets.confirmClose = !(data.tickets.confirmClose !== false);
    data.tickets.allowReopen = !(data.tickets.allowReopen !== false);
    StorageManager.saveGuildData(data);
    await interaction.update(ComponentsV2Builder.formatMessage(buildTicketConfigContainer(guild.id), true));
    return;
  }

  if (customId === "tktcfg_send_panel") {
    const data = StorageManager.getGuildData(guild.id);
    const chId = data.tickets.channelId || interaction.channelId;
    const ch = (await guild.channels.fetch(chId).catch(() => null)) as TextChannel | null;
    if (!ch || !ch.isTextBased()) {
      await interaction.reply({ content: "패널을 전송할 채널을 찾을 수 없습니다.", ephemeral: true });
      return;
    }
    data.tickets.channelId = ch.id;
    data.tickets.enabled = true;
    StorageManager.saveGuildData(data);

    const options = data.tickets.categories.map((c) => ({
      label: c.label,
      value: c.id,
      description: c.description,
    }));

    const tCfg = data.tickets;
    const tTitle = (tCfg.embedTitle || `${guild.name} 1:1 고객지원 센터`).replace(/{server}/g, guild.name);
    const tDesc = (tCfg.embedDescription || "운영진과의 비공개 문의가 필요하신 경우 아래 메뉴에서 문의 유형을 선택해 주세요.").replace(/{server}/g, guild.name);
    const tFooter = tCfg.embedFooter ? `\n\n> ${tCfg.embedFooter}` : "";
    const tColor = typeof tCfg.embedColor === "number"
      ? tCfg.embedColor
      : typeof tCfg.embedColor === "string" && !Number.isNaN(parseInt(tCfg.embedColor.replace("#", ""), 16))
        ? parseInt(tCfg.embedColor.replace("#", ""), 16)
        : 0x5865f2;

    const panelChildren: any[] = [
      ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SORA} ${tTitle}\n${tDesc}${tFooter}`),
    ];
    if (tCfg.embedImageUrl) {
      panelChildren.push({ type: 12, items: [{ media: { url: tCfg.embedImageUrl } }] });
    }
    panelChildren.push(ComponentsV2Builder.separator(true, 1));
    panelChildren.push(ComponentsV2Builder.actionRow(ComponentsV2Builder.stringSelect("ticket_open_select", options, "문의 유형을 선택하세요")));

    const panel = ComponentsV2Builder.container(panelChildren, tColor);
    await ch.send(ComponentsV2Builder.formatMessage(panel));
    await interaction.reply({ content: `<#${ch.id}> 채널에 문의 패널을 전송했습니다.`, ephemeral: true });
    return;
  }

  if (customId === "ticket_claim") {
    await TicketService.claimTicket(interaction);
    return;
  }

  if (customId === "ticket_close_btn") {
    const data = StorageManager.getGuildData(guild.id);
    if (data.tickets.confirmClose !== false) {
      const confirm = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(`# ${EMOJI_STRINGS.EXCLAMATION} 티켓 종료 확인\n정말로 이 문의 티켓을 종료하고 대화 내역을 기록한 뒤 채널을 삭제하시겠습니까?`),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.emojiButton("CHECK", "ticket_close_confirmed", { style: ButtonStyle.Danger }),
            ComponentsV2Builder.emojiButton("CANCEL", "cancel_action")
          ),
        ],
        0xed4245
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(confirm, true));
    } else {
      await TicketService.closeTicket(interaction);
    }
    return;
  }

  if (customId === "ticket_close_confirmed") {
    await TicketService.closeTicket(interaction);
    return;
  }

  // ==================== LOGGING & ANTI-RAID & LEVELING ====================
  if (customId === "logcfg_refresh") {
    await interaction.update(ComponentsV2Builder.formatMessage(buildLoggingConfigContainer(guild.id), true));
    return;
  }

  if (customId === "logcfg_toggle_all") {
    const data = StorageManager.getGuildData(guild.id);
    data.logging.enabled = !data.logging.enabled;
    StorageManager.saveGuildData(data);
    await interaction.update(ComponentsV2Builder.formatMessage(buildLoggingConfigContainer(guild.id), true));
    return;
  }

  if (customId === "logcfg_bind_all_here") {
    const data = StorageManager.getGuildData(guild.id);
    for (const k of Object.keys(LOG_EVENT_LABELS) as LogEventType[]) {
      data.logging.channels[k] = interaction.channelId;
    }
    data.logging.enabled = true;
    StorageManager.saveGuildData(data);
    await interaction.update(ComponentsV2Builder.formatMessage(buildLoggingConfigContainer(guild.id), true));
    return;
  }

  if (customId === "antiraid_toggle_main") {
    const data = StorageManager.getGuildData(guild.id);
    data.antiRaid.enabled = !data.antiRaid.enabled;
    StorageManager.saveGuildData(data);
    await interaction.reply({ content: `안티레이드 보호가 **${data.antiRaid.enabled ? "활성화" : "비활성화"}**되었습니다.`, ephemeral: true });
    return;
  }

  if (customId === "antiraid_toggle_filters") {
    const data = StorageManager.getGuildData(guild.id);
    data.antiRaid.blockShortUrls = !data.antiRaid.blockShortUrls;
    data.antiRaid.profanityFilter = !data.antiRaid.profanityFilter;
    StorageManager.saveGuildData(data);
    await interaction.reply({
      content: `피싱/단축URL 차단: **${data.antiRaid.blockShortUrls ? "ON" : "OFF"}**, 욕설 필터: **${data.antiRaid.profanityFilter ? "ON" : "OFF"}**`,
      ephemeral: true,
    });
    return;
  }

  if (customId === "antiraid_modal") {
    const data = StorageManager.getGuildData(guild.id);
    const modal = new ModalBuilder()
      .setCustomId("modal_antiraid")
      .setTitle("안티레이드 세부 임계치 설정")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("ar_age").setLabel("신규 계정 최소 가입일 (일)").setValue(String(data.antiRaid.minAccountAgeDays)).setStyle(TextInputStyle.Short).setRequired(true)
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("ar_threshold").setLabel("동시 입장 감지 인원수").setValue(String(data.antiRaid.raidJoinThreshold)).setStyle(TextInputStyle.Short).setRequired(true)
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("ar_regex").setLabel("정규식 블랙리스트 (쉼표 구분)").setValue(data.antiRaid.regexBlacklist.join(",")).setStyle(TextInputStyle.Paragraph).setRequired(false)
        )
      );
    await interaction.showModal(modal);
    return;
  }

  if (customId === "lvlcfg_toggle") {
    const data = StorageManager.getGuildData(guild.id);
    data.leveling.enabled = !data.leveling.enabled;
    StorageManager.saveGuildData(data);
    await interaction.reply({ content: `레벨링 시스템이 **${data.leveling.enabled ? "활성화" : "비활성화"}**되었습니다.`, ephemeral: true });
    return;
  }

  if (customId === "lvlcfg_modal") {
    const data = StorageManager.getGuildData(guild.id);
    const modal = new ModalBuilder()
      .setCustomId("modal_lvlcfg")
      .setTitle("레벨링 배율/쿨다운 설정")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("lvl_boost").setLabel("서버 부스터 배율 (예: 1.5)").setValue(String(data.leveling.boosterMultiplier)).setStyle(TextInputStyle.Short).setRequired(true)
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("lvl_cd").setLabel("XP 쿨다운 (초)").setValue(String(data.leveling.cooldownSeconds)).setStyle(TextInputStyle.Short).setRequired(true)
        )
      );
    await interaction.showModal(modal);
    return;
  }

  // ==================== WIKI & HELP & GAMES & STOPWATCH ====================
  if (customId === "quest_daily_claim") {
    const data = StorageManager.getGuildData(guild.id);
    const today = new Date().toISOString().slice(0, 10);
    if (!data.questProgress) data.questProgress = {};
    if (data.questProgress[user.id]?.date === today && data.questProgress[user.id]?.claimed) {
      await interaction.reply({ content: "이미 오늘 보상을 수령하셨습니다.", ephemeral: true });
      return;
    }
    data.questProgress[user.id] = { date: today, claimed: true };
    const rec = PointsService.getUserRecord(guild.id, user.id);
    rec.xp = (rec.xp || 0) + 50;
    data.points[user.id] = rec;
    StorageManager.saveGuildData(data);
    const newBal = PointsService.addPoints(guild.id, user.id, 250).points;
    await interaction.update(
      ComponentsV2Builder.formatMessage(
        ComponentsV2Builder.container(
          [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.CHECK} 일일 퀘스트 보상 수령 완료!\n+250P & +50 XP 지급! (현재 잔액: **${newBal.toLocaleString()}P**)`)],
          0x57f287
        ),
        true
      )
    );
    return;
  }

  if (customId === "bj_cancel") {
    blackjackSessions.delete(user.id);
    await interaction.update(
      ComponentsV2Builder.formatMessage(
        ComponentsV2Builder.container([ComponentsV2Builder.text(`# ${EMOJI_STRINGS.CANCEL} 블랙잭 취소됨`)], 0x747f8d),
        true
      )
    );
    return;
  }

  if (customId === "bj_hit" || customId === "bj_stand") {
    const bj = blackjackSessions.get(user.id);
    if (!bj) {
      await interaction.reply({ content: "진행 중인 블랙잭 게임이 없습니다. `/블랙잭` 으로 시작하세요.", ephemeral: true });
      return;
    }
    if (customId === "bj_hit") {
      bj.playerCards.push(drawCard());
      const pTotal = handTotal(bj.playerCards);
      if (pTotal > 21) {
        blackjackSessions.delete(user.id);
        const newBal = PointsService.addPoints(bj.guildId, user.id, -bj.bet).points;
        await interaction.update(
          ComponentsV2Builder.formatMessage(
            ComponentsV2Builder.container(
              [
                ComponentsV2Builder.text(
                  `# ${EMOJI_STRINGS.CANCEL} 블랙잭 — 버스트 패배! (${pTotal})\n• **내 패:** [${bj.playerCards.join(", ")}]\n• **변동:** -${bj.bet.toLocaleString()}P | **잔액:** **${newBal.toLocaleString()}P**`
                ),
              ],
              0xed4245
            ),
            true
          )
        );
        return;
      }
      await interaction.update(
        ComponentsV2Builder.formatMessage(
          ComponentsV2Builder.container(
            [
              ComponentsV2Builder.text(
                `# ${EMOJI_STRINGS.SORA} 블랙잭 테이블 (베팅: ${bj.bet.toLocaleString()}P)\n• **내 패:** [${bj.playerCards.join(", ")}] → 합계 **${pTotal}**\n• **딜러 패:** [${bj.dealerCards[0]}, ?]`
              ),
              ComponentsV2Builder.actionRow(
                ComponentsV2Builder.button("히트 (Hit)", "bj_hit", ButtonStyle.Primary),
                ComponentsV2Builder.button("스탠드 (Stand)", "bj_stand", ButtonStyle.Success)
              ),
            ],
            0x5865f2
          ),
          true
        )
      );
      return;
    }

    // Stand
    blackjackSessions.delete(user.id);
    while (handTotal(bj.dealerCards) < 17) {
      bj.dealerCards.push(drawCard());
    }
    const pTotal = handTotal(bj.playerCards);
    const dTotal = handTotal(bj.dealerCards);
    let net = 0;
    let resText = "무승부";
    if (dTotal > 21 || pTotal > dTotal) {
      net = bj.bet;
      resText = "승리!";
    } else if (pTotal < dTotal) {
      net = -bj.bet;
      resText = "패배";
    }
    const newBal = PointsService.addPoints(bj.guildId, user.id, net).points;
    await interaction.update(
      ComponentsV2Builder.formatMessage(
        ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${net > 0 ? EMOJI_STRINGS.CHECK : net === 0 ? EMOJI_STRINGS.EXCLAMATION : EMOJI_STRINGS.CANCEL} 블랙잭 — ${resText}\n` +
                `• **내 패:** [${bj.playerCards.join(", ")}] (**${pTotal}**)\n` +
                `• **딜러 패:** [${bj.dealerCards.join(", ")}] (**${dTotal}**)\n` +
                `• **변동:** ${net >= 0 ? `+${net.toLocaleString()}P` : `${net.toLocaleString()}P`} | **잔액:** **${newBal.toLocaleString()}P**`
            ),
          ],
          net > 0 ? 0x57f287 : net === 0 ? 0xfee75c : 0xed4245
        ),
        true
      )
    );
    return;
  }

  if (customId.startsWith("poll_vote_")) {
    const rest = customId.replace("poll_vote_", "");
    const lastIdx = rest.lastIndexOf("_");
    const pollId = rest.slice(0, lastIdx);
    const optIdx = Number(rest.slice(lastIdx + 1));
    const poll = pollSessions.get(pollId);
    if (!poll) {
      await interaction.reply({ content: "만료된 투표입니다.", ephemeral: true });
      return;
    }
    poll.votes[user.id] = optIdx;
    const totalVotes = Object.keys(poll.votes).length;
    const counts = poll.options.map((_, i) => Object.values(poll.votes).filter((v) => v === i).length);

    const lines = poll.options.map((o, i) => {
      const pct = totalVotes > 0 ? Math.round((counts[i] / totalVotes) * 100) : 0;
      const bar = "█".repeat(Math.round(pct / 10)) + "░".repeat(10 - Math.round(pct / 10));
      return `**${i + 1}. ${o}**\n\`${bar}\` ${counts[i]}표 (${pct}%)`;
    });

    const buttons = poll.options.map((opt, idx) =>
      ComponentsV2Builder.button(`${idx + 1}. ${opt.slice(0, 20)}`, `poll_vote_${pollId}_${idx}`, ButtonStyle.Primary)
    );

    await interaction.update(
      ComponentsV2Builder.formatMessage(
        ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SORA} ${poll.question}\n\n${lines.join("\n\n")}\n\n• **총 참여:** ${totalVotes}명`),
            ComponentsV2Builder.separator(true, 1),
            ComponentsV2Builder.actionRow(...buttons),
          ],
          0x5865f2
        )
      )
    );
    return;
  }

  if (customId.startsWith("wiki_page_")) {
    const parts = customId.replace("wiki_page_", "").split("_");
    const cat = decodeURIComponent(parts[0] || "all");
    const page = Number(parts[1]) || 1;
    await interaction.update(ComponentsV2Builder.formatMessage(buildWikiListContainer(guild.id, cat, page)));
    return;
  }

  if (customId.startsWith("confirm_wiki_move_")) {
    const rest = customId.replace("confirm_wiki_move_", "");
    const lastIdx = rest.lastIndexOf("_");
    const slug = rest.slice(0, lastIdx);
    const newCategory = decodeURIComponent(rest.slice(lastIdx + 1));
    const data = StorageManager.getGuildData(guild.id);
    const doc = data.wikiDocuments.find((d) => d.slug === slug);
    if (!doc) {
      await interaction.reply({ content: "대상 문서를 찾을 수 없습니다.", ephemeral: true });
      return;
    }
    const oldCat = doc.category;
    doc.category = newCategory;
    doc.version += 1;
    doc.updatedAt = new Date().toISOString();
    doc.history.push({ version: doc.version, editorId: user.id, updatedAt: doc.updatedAt, summary: `분류 이동: ${oldCat} -> ${newCategory}` });
    StorageManager.saveGuildData(data);
    await interaction.update(
      ComponentsV2Builder.formatMessage(
        ComponentsV2Builder.container([ComponentsV2Builder.text(`# ${EMOJI_STRINGS.CHECK} 문서 이동 완료\n\`${slug}\` 분류가 \`${oldCat}\` → \`${newCategory}\` 로 이동되었습니다.`)], 0x57f287),
        true
      )
    );
    return;
  }

  if (customId === "help_refresh") {
    await interaction.reply({ content: "도움말이 최신 상태입니다.", ephemeral: true });
    return;
  }

  if (customId === "game_updown_guess") {
    const session = updownSessions.get(user.id);
    if (!session) {
      await interaction.reply({ content: "진행 중인 업다운 게임이 없습니다. `/업다운`으로 시작하세요.", ephemeral: true });
      return;
    }
    const modal = new ModalBuilder()
      .setCustomId("modal_updown_guess")
      .setTitle("업다운 숫자 추측")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("guess_input").setLabel(`1 ~ ${session.max} 사이의 숫자`).setStyle(TextInputStyle.Short).setRequired(true)
        )
      );
    await interaction.showModal(modal);
    return;
  }

  if (customId === "game_typing_submit") {
    const session = typingSessions.get(user.id);
    if (!session) {
      await interaction.reply({ content: "진행 중인 타자 게임이 없습니다. `/타자연습`으로 시작하세요.", ephemeral: true });
      return;
    }
    const modal = new ModalBuilder()
      .setCustomId("modal_typing_submit")
      .setTitle("타자 문장 입력")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder().setCustomId("typing_input").setLabel("제시된 문장을 그대로 입력하세요").setStyle(TextInputStyle.Paragraph).setRequired(true)
        )
      );
    await interaction.showModal(modal);
    return;
  }

  if (customId.startsWith("sw_")) {
    let st = stopwatchSessions.get(user.id);
    if (!st) {
      st = { start: Date.now(), elapsed: 0, running: true, laps: [] };
      stopwatchSessions.set(user.id, st);
    }
    if (customId === "sw_toggle") {
      if (st.running) {
        st.elapsed += Date.now() - st.start;
        st.running = false;
      } else {
        st.start = Date.now();
        st.running = true;
      }
    } else if (customId === "sw_lap") {
      const cur = st.running ? st.elapsed + (Date.now() - st.start) : st.elapsed;
      st.laps.push(cur);
    } else if (customId === "sw_reset") {
      st = { start: Date.now(), elapsed: 0, running: false, laps: [] };
      stopwatchSessions.set(user.id, st);
    }
    const totalMs = st.running ? st.elapsed + (Date.now() - st.start) : st.elapsed;
    const lapsText = st.laps.length > 0 ? st.laps.map((l, i) => `Lap ${i + 1}: ${(l / 1000).toFixed(2)}초`).join("\n") : "없음";
    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.SORA} 개인 스톱워치\n• **상태:** ${st.running ? "작동 중" : "일시정지"}\n• **경과 시간:** **${(totalMs / 1000).toFixed(2)}초**\n\n### 랩 기록\n${lapsText}`
        ),
        ComponentsV2Builder.separator(true, 1),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.button("일시정지/재개", "sw_toggle", ButtonStyle.Primary),
          ComponentsV2Builder.button("랩 기록", "sw_lap", ButtonStyle.Secondary),
          ComponentsV2Builder.emojiButton("RELOAD", "sw_refresh"),
          ComponentsV2Builder.emojiButton("TRASH", "sw_reset", { style: ButtonStyle.Danger })
        ),
      ],
      0x5865f2
    );
    await interaction.update(ComponentsV2Builder.formatMessage(container, true));
    return;
  }
}

async function handleStringSelect(interaction: StringSelectMenuInteraction) {
  const { customId, values, guild, user } = interaction;
  if (!guild) return;

  if (customId === "verify_wizard_methods") {
    const key = `${guild.id}_${user.id}`;
    const cur = wizardStates.get(key) || { roleMappings: {} };
    wizardStates.set(key, { ...cur, methods: values });
    await interaction.deferUpdate();
    return;
  }

  if (customId.startsWith("chcfg_perm_select_")) {
    wizardStates.set(`chperm_${guild.id}_${user.id}`, values);
    await interaction.deferUpdate();
    return;
  }

  if (customId === "srvcfg_filter_select") {
    await interaction.update(ComponentsV2Builder.formatMessage(buildServerSettingsPage(guild.id, values[0], 1), true));
    return;
  }

  if (customId === "autorole_cfg_target") {
    const key = `autorole_${guild.id}_${user.id}`;
    const cur = wizardStates.get(key) || {};
    wizardStates.set(key, { ...cur, target: values[0] });
    await interaction.deferUpdate();
    return;
  }

  if (customId === "autorole_list_filter") {
    const f = values[0] === "all_target" ? "all" : values[0];
    await interaction.update(ComponentsV2Builder.formatMessage(buildAutoRoleListContainer(guild.id, f, 1), true));
    return;
  }

  if (customId === "automsg_list_filter") {
    await interaction.update(ComponentsV2Builder.formatMessage(buildAutoMessageListContainer(guild.id, values[0], 1), true));
    return;
  }

  if (customId === "warn_list_filter") {
    await interaction.update(ComponentsV2Builder.formatMessage(buildWarningListContainer(guild.id, values[0], 1), true));
    return;
  }

  if (customId === "wiki_list_filter") {
    await interaction.update(ComponentsV2Builder.formatMessage(buildWikiListContainer(guild.id, values[0], 1)));
    return;
  }

  if (customId.startsWith("wiki_cat_replace_")) {
    const oldCat = decodeURIComponent(customId.replace("wiki_cat_replace_", ""));
    const newCat = values[0];
    const data = StorageManager.getGuildData(guild.id);
    for (const d of data.wikiDocuments) {
      if (d.category === oldCat) d.category = newCat;
    }
    data.wikiCategories = (data.wikiCategories || []).filter((c) => c.name !== oldCat);
    StorageManager.saveGuildData(data);
    await interaction.update(
      ComponentsV2Builder.formatMessage(
        ComponentsV2Builder.container([ComponentsV2Builder.text(`# ${EMOJI_STRINGS.CHECK} 분류 삭제 및 문서 이관 완료\n\`${oldCat}\` 분류의 문서를 \`${newCat}\` 로 안전하게 이동했습니다.`)], 0x57f287),
        true
      )
    );
    return;
  }

  if (customId === "ticket_open_select") {
    const catId = values[0];
    const data = StorageManager.getGuildData(guild.id);
    if (data.tickets.preOpenModal !== false) {
      const modal = new ModalBuilder()
        .setCustomId(`modal_ticket_open_${catId}`)
        .setTitle("1:1 문의 접수 내용 입력")
        .addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder().setCustomId("tkt_subject").setLabel("문의 제목").setStyle(TextInputStyle.Short).setRequired(true)
          ),
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder().setCustomId("tkt_desc").setLabel("상세 문의 내용").setStyle(TextInputStyle.Paragraph).setRequired(true)
          )
        );
      await interaction.showModal(modal);
    } else {
      await TicketService.openTicket(interaction, catId);
    }
    return;
  }

  if (customId === "logcfg_event_select") {
    const eventKey = values[0] as LogEventType;
    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.SETTINGS} [${LOG_EVENT_LABELS[eventKey]}] 로그 채널 지정\n이 이벤트를 기록할 텍스트 채널을 아래에서 선택하세요.`
        ),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.channelSelect(`logcfg_bind_${eventKey}`, `${LOG_EVENT_LABELS[eventKey]} 채널 선택`)
        ),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.emojiButton("PREV", "logcfg_refresh")
        ),
      ],
      0x5865f2
    );
    await interaction.update(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  if (customId === "help_category_select") {
    const cat = values[0];
    const guides: Record<string, string> = {
      security: "`/인증구성` `/로그설정` `/안티레이드` `/채널잠금` `/채널삭제` `/채널설정`",
      moderation: "`/경고` `/경고제거` `/경고목록` `/타임아웃` `/타임아웃해제` `/킥` `/밴` `/밴해제` `/차단목록` `/청소` `/문의구성`",
      wiki_auto: "`/위키문서작성` `/위키문서편집` `/위키문서검색` `/위키문서목록` `/위키문서이동` `/위키문서분류` `/위키문서태그` `/위키문서연결` `/위키문서링크` `/가입안내설정` `/퇴장안내설정` `/자동역할*` `/자동메시지*` `/일일요약` `/주간요약` `/월간요약`",
      economy: "`/출석체크` `/지갑` `/송금` `/상점` `/가방` `/도박` `/돌림판` `/슬롯머신` `/러시안룰렛` `/복권` `/아르바이트` `/포인트순위` `/레벨` `/레벨순위` `/레벨설정`",
      utility: "`/계산기` `/단위변환` `/진법변환` `/날짜계산` `/시간대변환` `/타임스탬프변환` `/초읽기` `/스톱워치` `/d데이` `/확률계산` `/날씨` `/환율` `/qr생성` `/qr읽기` `/파일정보` `/이미지정보` `/랜덤추첨` `/업다운` `/타자연습`",
    };
    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(`# ${EMOJI_STRINGS.HELP} 명령어 안내\n${guides[cat] || ""}`),
        ComponentsV2Builder.actionRow(ComponentsV2Builder.linkButton("웹 대시보드", "https://sora.koharu.live/dashboard")),
      ],
      0x5865f2
    );
    await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  if (customId.startsWith("selfrole_select_")) {
    const member = await guild.members.fetch(user.id).catch(() => null);
    if (!member) return;
    const added: string[] = [];
    const removed: string[] = [];
    for (const roleId of values) {
      if (member.roles.cache.has(roleId)) {
        await member.roles.remove(roleId).catch(() => {});
        removed.push(`<@&${roleId}>`);
      } else {
        await member.roles.add(roleId).catch(() => {});
        added.push(`<@&${roleId}>`);
      }
    }
    await interaction.reply({
      content: `${EMOJI_STRINGS.CHECK} 역할이 업데이트되었습니다.${added.length ? `\n• 지급: ${added.join(", ")}` : ""}${removed.length ? `\n• 해제: ${removed.join(", ")}` : ""}`,
      ephemeral: true,
    });
    return;
  }

  if (customId === "shop_buy_select") {
    const itemId = values[0];
    const res = PointsService.buyShopItem(guild.id, user.id, itemId);
    if (!res.success) {
      await interaction.reply({ content: res.error || "구매 실패", ephemeral: true });
      return;
    }
    if (res.item?.roleId) {
      const member = await guild.members.fetch(user.id).catch(() => null);
      if (member) await member.roles.add(res.item.roleId).catch(() => {});
    }
    await interaction.reply({
      content: `${EMOJI_STRINGS.CHECK} **${res.item?.name}** 구매가 완료되었습니다! (${res.item?.price.toLocaleString()}P 차감)`,
      ephemeral: true,
    });
    return;
  }

  if (customId === "game_work_select") {
    const job = values[0];
    const reward = 100 + Math.floor(Math.random() * 120);
    const data = StorageManager.getGuildData(guild.id);
    const rec = PointsService.getUserRecord(guild.id, user.id);
    rec.lastWorkAt = new Date().toISOString();
    StorageManager.saveGuildData(data);
    const newBal = PointsService.addPoints(guild.id, user.id, reward).points;
    const gif = MediaService.generateWorkGif(job, reward);

    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.CHECK} 아르바이트 완료 (${job})\n• **획득 보상:** +${reward.toLocaleString()}P\n• **현재 잔액:** **${newBal.toLocaleString()}P**`
        ),
        ComponentsV2Builder.mediaGallery([{ url: "attachment://work.gif" }]),
      ],
      0x57f287
    );
    await interaction.update(ComponentsV2Builder.formatMessage(container, true, [gif]));
    return;
  }
}

async function handleChannelSelect(interaction: ChannelSelectMenuInteraction) {
  const { customId, values, guild, user } = interaction;
  if (!guild) return;

  if (customId === "verify_wizard_channel") {
    const key = `${guild.id}_${user.id}`;
    const cur = wizardStates.get(key) || {};
    wizardStates.set(key, { ...cur, channelId: values[0] });
    await interaction.deferUpdate();
    return;
  }

  if (customId === "welcome_cfg_channel") {
    const key = `welcome_${guild.id}_${user.id}`;
    const cur = wizardStates.get(key) || {};
    wizardStates.set(key, { ...cur, channelId: values[0] });
    await interaction.deferUpdate();
    return;
  }

  if (customId === "goodbye_cfg_channel") {
    const key = `goodbye_${guild.id}_${user.id}`;
    const cur = wizardStates.get(key) || {};
    wizardStates.set(key, { ...cur, channelId: values[0] });
    await interaction.deferUpdate();
    return;
  }

  if (customId === "automsg_cfg_channel") {
    const key = `automsg_${guild.id}_${user.id}`;
    const cur = wizardStates.get(key) || {};
    wizardStates.set(key, { ...cur, channelId: values[0] });
    await interaction.deferUpdate();
    return;
  }

  if (customId === "tktcfg_panel_channel") {
    const data = StorageManager.getGuildData(guild.id);
    data.tickets.channelId = values[0];
    StorageManager.saveGuildData(data);
    await interaction.update(ComponentsV2Builder.formatMessage(buildTicketConfigContainer(guild.id), true));
    return;
  }

  if (customId.startsWith("logcfg_bind_")) {
    const eventKey = customId.replace("logcfg_bind_", "") as LogEventType;
    const data = StorageManager.getGuildData(guild.id);
    data.logging.channels[eventKey] = values[0];
    data.logging.enabled = true;
    StorageManager.saveGuildData(data);
    await interaction.update(ComponentsV2Builder.formatMessage(buildLoggingConfigContainer(guild.id), true));
    return;
  }

  if (customId === "lvlcfg_channel") {
    const data = StorageManager.getGuildData(guild.id);
    data.leveling.announcementChannelId = values[0];
    StorageManager.saveGuildData(data);
    await interaction.reply({ content: `레벨업 알림 채널이 <#${values[0]}> 로 설정되었습니다.`, ephemeral: true });
    return;
  }
}

async function handleRoleSelect(interaction: RoleSelectMenuInteraction) {
  const { customId, values, guild, user } = interaction;
  if (!guild) return;

  if (customId.startsWith("verify_wizard_role_")) {
    const method = customId.replace("verify_wizard_role_", "");
    const key = `${guild.id}_${user.id}`;
    const cur = wizardStates.get(key) || { roleMappings: {} };
    if (!cur.roleMappings) cur.roleMappings = {};
    cur.roleMappings[method] = values[0];
    wizardStates.set(key, cur);
    await interaction.deferUpdate();
    return;
  }

  if (customId.startsWith("chcfg_role_select_")) {
    const channelId = customId.replace("chcfg_role_select_", "");
    const roleId = values[0];
    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.SETTINGS} 채널 역할 권한 편집\n• **채널:** <#${channelId}>\n• **대상 역할:** <@&${roleId}>\n\n아래에서 변경할 Discord 권한(복수 선택 가능)을 선택한 뒤 **허용 / 기본(상속) / 거부** 버튼을 누르세요.`
        ),
        ComponentsV2Builder.separator(true, 1),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.stringSelect(
            `chcfg_perm_select_${channelId}_${roleId}`,
            CHANNEL_PERM_GROUPS.map((p) => ({ label: p.label, value: p.value, description: p.desc })),
            "변경할 채널 권한 선택 (최대 25개)",
            1,
            25
          )
        ),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.button("허용 (Allow)", `chcfg_perm_mode_${channelId}_${roleId}_allow`, ButtonStyle.Success),
          ComponentsV2Builder.button("기본값 (Inherit)", `chcfg_perm_mode_${channelId}_${roleId}_neutral`, ButtonStyle.Secondary),
          ComponentsV2Builder.button("거부 (Deny)", `chcfg_perm_mode_${channelId}_${roleId}_deny`, ButtonStyle.Danger)
        ),
      ],
      0x5865f2
    );
    await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  if (customId === "autorole_cfg_role") {
    const key = `autorole_${guild.id}_${user.id}`;
    const cur = wizardStates.get(key) || {};
    wizardStates.set(key, { ...cur, roleId: values[0] });
    await interaction.deferUpdate();
    return;
  }

  if (customId === "tktcfg_support_role") {
    const data = StorageManager.getGuildData(guild.id);
    data.tickets.supportRoleId = values[0];
    StorageManager.saveGuildData(data);
    await interaction.update(ComponentsV2Builder.formatMessage(buildTicketConfigContainer(guild.id), true));
    return;
  }
}

async function handleModalSubmit(interaction: ModalSubmitInteraction) {
  const { customId, guild, user } = interaction;
  if (!guild) return;

  if (customId === "modal_captcha_answer") {
    const input = interaction.fields.getTextInputValue("captcha_input").trim().toUpperCase();
    const expected = captchaSessions.get(`${guild.id}_${user.id}`);
    if (!expected) {
      await interaction.reply({ content: "만료된 캡챠 세션입니다. 다시 시도해 주세요.", ephemeral: true });
      return;
    }
    if (input !== expected) {
      await interaction.reply({ content: "입력한 코드가 일치하지 않습니다.", ephemeral: true });
      return;
    }
    captchaSessions.delete(`${guild.id}_${user.id}`);
    const data = StorageManager.getGuildData(guild.id);
    const roleId = data.verification.roleMappings["captcha"];
    if (roleId) {
      const member = await guild.members.fetch(user.id);
      await member.roles.add(roleId);
      data.verificationSessions.push({
        id: `cap_${Date.now()}`,
        guildId: guild.id,
        userId: user.id,
        method: "captcha",
        status: "verified",
        roleId,
        createdAt: new Date().toISOString(),
        expiresAt: new Date().toISOString(),
      });
      StorageManager.saveGuildData(data);
      UserManager.recordVerification(user.id, "captcha");
    }
    await interaction.reply({ content: `${EMOJI_STRINGS.CHECK} 캡챠 인증이 완료되어 역할이 지급되었습니다!`, ephemeral: true });
    return;
  }

  if (customId === "modal_email_input") {
    const email = interaction.fields.getTextInputValue("email_address").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      await interaction.reply({ content: "올바른 이메일 주소 형식이 아닙니다.", ephemeral: true });
      return;
    }
    const data = StorageManager.getGuildData(guild.id);
    const roleId = data.verification.roleMappings["email"];
    if (!roleId) {
      await interaction.reply({ content: "이메일 인증 역할이 설정되지 않았습니다.", ephemeral: true });
      return;
    }
    await interaction.deferReply({ ephemeral: true });
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const res = await ResendService.sendVerificationCode(email, code, guild.name);
    if (!res.success) {
      await interaction.editReply({ content: `이메일 발송 실패: ${res.error}` });
      return;
    }
    emailSessions.set(`${guild.id}_${user.id}`, { code, roleId, email });
    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.SORA} 이메일 인증 코드 발송 완료\n\`${email}\` 로 6자리 인증 코드를 발송했습니다.\n아래 **[코드 입력]** 버튼을 눌러 코드를 입력해 주세요.`
        ),
        ComponentsV2Builder.actionRow(ComponentsV2Builder.button("코드 입력", "email_code_submit_btn", ButtonStyle.Primary)),
      ],
      0x5865f2
    );
    await interaction.editReply(ComponentsV2Builder.formatMessage(container, true));
    return;
  }

  if (customId === "modal_email_code") {
    const codeInput = interaction.fields.getTextInputValue("email_code").trim();
    const session = emailSessions.get(`${guild.id}_${user.id}`);
    if (!session) {
      await interaction.reply({ content: "만료된 이메일 인증 세션입니다.", ephemeral: true });
      return;
    }
    if (codeInput !== session.code) {
      await interaction.reply({ content: "인증 코드가 일치하지 않습니다.", ephemeral: true });
      return;
    }
    emailSessions.delete(`${guild.id}_${user.id}`);
    const member = await guild.members.fetch(user.id);
    await member.roles.add(session.roleId);
    const data = StorageManager.getGuildData(guild.id);
    data.verificationSessions.push({
      id: `eml_${Date.now()}`,
      guildId: guild.id,
      userId: user.id,
      method: "email",
      status: "verified",
      roleId: session.roleId,
      createdAt: new Date().toISOString(),
      expiresAt: new Date().toISOString(),
    });
    StorageManager.saveGuildData(data);
    UserManager.recordVerification(user.id, "email", session.email);
    await LogService.sendLog(guild, "verification", {
      title: "이메일 인증 완료",
      description: `• **유저:** <@${user.id}>\n• **이메일:** \`${session.email}\`\n• **지급 역할:** <@&${session.roleId}>`,
      color: 0x57f287,
    });
    await interaction.reply({ content: `${EMOJI_STRINGS.CHECK} 이메일 인증이 완료되어 <@&${session.roleId}> 역할이 지급되었습니다!`, ephemeral: true });
    return;
  }

  if (customId.startsWith("modal_chcfg_")) {
    const channelId = customId.replace("modal_chcfg_", "");
    const ch = (await guild.channels.fetch(channelId).catch(() => null)) as TextChannel | null;
    if (!ch) return;
    const name = interaction.fields.getTextInputValue("ch_name").trim();
    const topic = interaction.fields.getTextInputValue("ch_topic").trim();
    const slow = Math.min(21600, Math.max(0, parseInt(interaction.fields.getTextInputValue("ch_slow")) || 0));
    await ch.edit({ name, topic: topic || null, rateLimitPerUser: slow });
    await interaction.reply({ content: `${EMOJI_STRINGS.CHECK} <#${ch.id}> 채널 정보가 수정되었습니다.`, ephemeral: true });
    return;
  }

  if (customId === "modal_welcome_cfg") {
    const enabled = interaction.fields.getTextInputValue("w_enabled").trim().toLowerCase() === "on";
    const template = interaction.fields.getTextInputValue("w_template").trim();
    const key = `welcome_${guild.id}_${user.id}`;
    const cur = wizardStates.get(key) || {};
    wizardStates.set(key, { ...cur, enabled, template });
    const data = StorageManager.getGuildData(guild.id);
    const preview = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.SEARCH} 가입 안내 변경 미리보기\n` +
            `• **상태:** ${data.welcome.enabled ? "활성" : "비활성"} → **${enabled ? "활성" : "비활성"}**\n` +
            `• **채널:** ${data.welcome.channelId ? `<#${data.welcome.channelId}>` : "미지정"} → **${cur.channelId ? `<#${cur.channelId}>` : data.welcome.channelId ? `<#${data.welcome.channelId}>` : "미지정"}**\n` +
            `• **변경 후 문구:**\n> ${template}\n\n완료 버튼을 눌러야 DB에 반영됩니다.`
        ),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.emojiButton("CHECK", "welcome_cfg_commit", { style: ButtonStyle.Success }),
          ComponentsV2Builder.emojiButton("CANCEL", "cancel_action")
        ),
      ],
      0x5865f2
    );
    await interaction.reply(ComponentsV2Builder.formatMessage(preview, true));
    return;
  }

  if (customId === "modal_goodbye_cfg") {
    const enabled = interaction.fields.getTextInputValue("g_enabled").trim().toLowerCase() === "on";
    const template = interaction.fields.getTextInputValue("g_template").trim();
    const key = `goodbye_${guild.id}_${user.id}`;
    const cur = wizardStates.get(key) || {};
    wizardStates.set(key, { ...cur, enabled, template });
    const data = StorageManager.getGuildData(guild.id);
    const preview = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.SEARCH} 퇴장 안내 변경 미리보기\n` +
            `• **상태:** ${data.goodbye.enabled ? "활성" : "비활성"} → **${enabled ? "활성" : "비활성"}**\n` +
            `• **채널:** ${data.goodbye.channelId ? `<#${data.goodbye.channelId}>` : "미지정"} → **${cur.channelId ? `<#${cur.channelId}>` : data.goodbye.channelId ? `<#${data.goodbye.channelId}>` : "미지정"}**\n` +
            `• **변경 후 문구:**\n> ${template}\n\n완료 버튼을 눌러야 DB에 반영됩니다.`
        ),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.emojiButton("CHECK", "goodbye_cfg_commit", { style: ButtonStyle.Success }),
          ComponentsV2Builder.emojiButton("CANCEL", "cancel_action")
        ),
      ],
      0x5865f2
    );
    await interaction.reply(ComponentsV2Builder.formatMessage(preview, true));
    return;
  }

  if (customId === "modal_automsg_cfg") {
    const interval = Math.max(10, parseInt(interaction.fields.getTextInputValue("am_interval")) || 60);
    const content = interaction.fields.getTextInputValue("am_content").trim();
    const key = `automsg_${guild.id}_${user.id}`;
    const cur = wizardStates.get(key) || {};
    wizardStates.set(key, { ...cur, intervalMinutes: interval, content });

    const preview = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.SEARCH} 자동 메시지 미리보기\n• **채널:** ${cur.channelId ? `<#${cur.channelId}>` : "미선택"}\n• **주기:** ${interval}분\n• **내용:**\n> ${content}\n\n완료 버튼을 누르면 DB에 저장됩니다.`
        ),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.emojiButton("CHECK", "automsg_cfg_commit", { style: ButtonStyle.Success }),
          ComponentsV2Builder.emojiButton("CANCEL", "cancel_action")
        ),
      ],
      0x5865f2
    );
    await interaction.reply(ComponentsV2Builder.formatMessage(preview, true));
    return;
  }

  if (customId === "modal_tktcfg_options") {
    const data = StorageManager.getGuildData(guild.id);
    data.tickets.maxOpenPerUser = Math.max(1, parseInt(interaction.fields.getTextInputValue("t_max")) || 2);
    data.tickets.autoCloseHours = Math.max(1, parseInt(interaction.fields.getTextInputValue("t_autoclose")) || 24);
    data.tickets.welcomeMessage = interaction.fields.getTextInputValue("t_welcome").trim();
    StorageManager.saveGuildData(data);
    await interaction.reply(ComponentsV2Builder.formatMessage(buildTicketConfigContainer(guild.id), true));
    return;
  }

  if (customId === "modal_tktcfg_category") {
    const id = interaction.fields.getTextInputValue("cat_id").trim().toLowerCase();
    const label = interaction.fields.getTextInputValue("cat_label").trim();
    const description = interaction.fields.getTextInputValue("cat_desc").trim();
    const data = StorageManager.getGuildData(guild.id);
    data.tickets.categories.push({ id, label, description });
    StorageManager.saveGuildData(data);
    await interaction.reply(ComponentsV2Builder.formatMessage(buildTicketConfigContainer(guild.id), true));
    return;
  }

  if (customId.startsWith("modal_ticket_open_")) {
    const catId = customId.replace("modal_ticket_open_", "");
    const subject = interaction.fields.getTextInputValue("tkt_subject").trim();
    const desc = interaction.fields.getTextInputValue("tkt_desc").trim();
    await TicketService.openTicket(interaction as any, catId, { subject, desc });
    return;
  }

  if (customId === "modal_antiraid") {
    const data = StorageManager.getGuildData(guild.id);
    data.antiRaid.minAccountAgeDays = Math.max(0, parseInt(interaction.fields.getTextInputValue("ar_age")) || 7);
    data.antiRaid.raidJoinThreshold = Math.max(2, parseInt(interaction.fields.getTextInputValue("ar_threshold")) || 5);
    const regexStr = interaction.fields.getTextInputValue("ar_regex").trim();
    data.antiRaid.regexBlacklist = regexStr ? regexStr.split(",").map((s) => s.trim()).filter(Boolean) : [];
    StorageManager.saveGuildData(data);
    await interaction.reply({ content: `${EMOJI_STRINGS.CHECK} 안티레이드 임계치 및 정규식 필터가 저장되었습니다.`, ephemeral: true });
    return;
  }

  if (customId === "modal_lvlcfg") {
    const data = StorageManager.getGuildData(guild.id);
    data.leveling.boosterMultiplier = Math.max(1, parseFloat(interaction.fields.getTextInputValue("lvl_boost")) || 1.5);
    data.leveling.cooldownSeconds = Math.max(5, parseInt(interaction.fields.getTextInputValue("lvl_cd")) || 30);
    StorageManager.saveGuildData(data);
    await interaction.reply({ content: `${EMOJI_STRINGS.CHECK} 레벨링 설정이 저장되었습니다.`, ephemeral: true });
    return;
  }

  if (customId === "modal_updown_guess") {
    const session = updownSessions.get(user.id);
    if (!session) return;
    const guess = parseInt(interaction.fields.getTextInputValue("guess_input"));
    if (Number.isNaN(guess)) {
      await interaction.reply({ content: "유효한 숫자를 입력하세요.", ephemeral: true });
      return;
    }
    session.attempts += 1;
    if (guess === session.target) {
      updownSessions.delete(user.id);
      const reward = 50;
      if (guild) PointsService.addPoints(guild.id, user.id, reward);
      await interaction.reply({ content: `${EMOJI_STRINGS.CHECK} 정답입니다! (**${session.target}**, ${session.attempts}회 만에 성공, +${reward}P)`, ephemeral: true });
    } else if (guess < session.target) {
      await interaction.reply({ content: `📈 **UP!** (${guess}보다 큰 숫자입니다. 시도: ${session.attempts}회)`, ephemeral: true });
    } else {
      await interaction.reply({ content: `📉 **DOWN!** (${guess}보다 작은 숫자입니다. 시도: ${session.attempts}회)`, ephemeral: true });
    }
    return;
  }

  if (customId === "modal_typing_submit") {
    const session = typingSessions.get(user.id);
    if (!session) return;
    const input = interaction.fields.getTextInputValue("typing_input").trim();
    const sec = Math.max(0.5, (Date.now() - session.startTime) / 1000);
    typingSessions.delete(user.id);

    let matches = 0;
    const len = Math.max(session.sentence.length, input.length);
    for (let i = 0; i < Math.min(session.sentence.length, input.length); i++) {
      if (session.sentence[i] === input[i]) matches++;
    }
    const accuracy = Math.round((matches / len) * 100);
    const cpm = Math.round((input.length / sec) * 60);
    const reward = accuracy >= 90 ? 40 : 10;
    if (guild) PointsService.addPoints(guild.id, user.id, reward);

    await interaction.reply({
      content: `${EMOJI_STRINGS.CHECK} 타자 측정 완료! 정확도: **${accuracy}%**, 속도: **${cpm} 타/분** (${sec.toFixed(1)}초, +${reward}P)`,
      ephemeral: true,
    });
    return;
  }
}
