import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { StorageManager } from "../database/storage.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";

const METHOD_LABELS: Record<string, string> = {
  phone: "전화번호 인증 (Sendwich SMS)",
  email: "이메일 인증 (Resend)",
  button: "버튼 간편 인증",
  captcha: "캡챠 이미지 인증",
};

export const verificationCommand = {
  data: new SlashCommandBuilder()
    .setName("인증구성")
    .setDescription("서버 인증 시스템(전화번호/이메일/버튼/캡챠)을 단계별로 구성하고 전송합니다. (관리자 전용)")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId || !interaction.guild) {
      await interaction.reply({ content: "서버 내에서만 실행할 수 있습니다.", ephemeral: true });
      return;
    }

    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      await interaction.reply({ content: "관리자 권한이 부족합니다.", ephemeral: true });
      return;
    }

    const data = StorageManager.getGuildData(interaction.guildId);
    const v = data.verification;

    const currentLines: string[] = [];
    if (v.enabled && v.methods.length > 0) {
      currentLines.push(`• **상태:** 활성화됨`);
      currentLines.push(`• **전송 채널:** ${v.channelId ? `<#${v.channelId}>` : "미지정"}`);
      currentLines.push(
        `• **수단 및 역할:**\n` +
          v.methods
            .map((m) => `  - ${METHOD_LABELS[m] || m} → ${v.roleMappings[m] ? `<@&${v.roleMappings[m]}>` : "미지정"}`)
            .join("\n")
      );
    } else {
      currentLines.push("• **현재 상태:** 미구성 (비활성)");
    }

    const children: any[] = [
      ComponentsV2Builder.text(
        `# ${EMOJI_STRINGS.SORA} 인증 시스템 구성 마법사 [1/3]\n\n### 현재 저장된 설정\n${currentLines.join("\n")}\n\n**적용할 인증 수단을 선택하세요.** (복수 선택 가능)\n서로 다른 역할을 지정하면 모두 인증할 수 있으며, **같은 역할을 지급하는 수단은 1개만 인증**할 수 있습니다.`
      ),
      ComponentsV2Builder.separator(true, 1),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.stringSelect(
          "verify_wizard_methods",
          [
            {
              label: "전화번호 인증 (Sendwich SMS)",
              value: "phone",
              description: "Sendwich API로 휴대폰 점유 인증",
              default: v.methods.includes("phone"),
            },
            {
              label: "이메일 인증 (Resend)",
              value: "email",
              description: "이메일 6자리 인증 코드 확인",
              default: v.methods.includes("email"),
            },
            {
              label: "버튼 간편 인증",
              value: "button",
              description: "버튼 클릭으로 즉시 역할 지급",
              default: v.methods.includes("button"),
            },
            {
              label: "캡챠 이미지 인증",
              value: "captcha",
              description: "고화질 왜곡 문자 이미지 입력 확인",
              default: v.methods.includes("captcha"),
            },
          ],
          "인증 수단을 선택하세요 (복수 선택 가능)",
          1,
          4
        )
      ),
      ComponentsV2Builder.separator(false, 1),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.emojiButton("NEXT", "verify_wizard_step1_next"),
        ...(v.enabled ? [ComponentsV2Builder.emojiButton("TRASH", "verify_wizard_disable", { style: 4 })] : []),
        ComponentsV2Builder.emojiButton("CANCEL", "verify_wizard_cancel")
      ),
    ];

    const container = ComponentsV2Builder.container(children, 0x5865f2);
    await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
  },
};
