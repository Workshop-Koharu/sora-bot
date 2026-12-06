import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { StorageManager } from "../database/storage.js";
import { DEVELOPER_ID, EMOJI_STRINGS } from "../constants/emojis.js";

export const statsCommand = {
  data: new SlashCommandBuilder()
    .setName("명령어통계")
    .setDescription("기간과 집계 기준별 명령어 호출 건수와 비율을 확인합니다. (개발자 전용)")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption((opt) =>
      opt
        .setName("기간")
        .setDescription("집계 기간 선택")
        .addChoices(
          { name: "전체 누적", value: "all" },
          { name: "최근 24시간", value: "24h" },
          { name: "최근 7일", value: "7d" },
          { name: "최근 30일", value: "30d" }
        )
    )
    .addStringOption((opt) =>
      opt
        .setName("기준")
        .setDescription("정렬 및 집계 기준")
        .addChoices(
          { name: "총 호출 수", value: "calls" },
          { name: "성공률", value: "success" },
          { name: "평균 응답 시간", value: "latency" }
        )
    ),

  async execute(interaction: ChatInputCommandInteraction) {
    // Strictly developer-only (!!!)
    if (interaction.user.id !== DEVELOPER_ID) {
      const denied = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.EXCLAMATION} 접근 거부 (개발자 전용)\n이 명령어는 지정된 봇 개발자(\`${DEVELOPER_ID}\`)만 실행할 수 있습니다.`
          ),
        ],
        0xed4245
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(denied, true));
      return;
    }

    const period = interaction.options.getString("기간") || "all";
    const criteria = interaction.options.getString("기준") || "calls";
    const metrics = StorageManager.getCommandMetrics();

    const now = Date.now();
    const cutoffMs =
      period === "24h"
        ? now - 24 * 60 * 60 * 1000
        : period === "7d"
        ? now - 7 * 24 * 60 * 60 * 1000
        : period === "30d"
        ? now - 30 * 24 * 60 * 60 * 1000
        : 0;

    // Distinguish 0 vs 미수집 (not collected / no data in window)
    const filtered = metrics.filter((m) => {
      if (cutoffMs === 0) return true;
      return new Date(m.lastUsedAt).getTime() >= cutoffMs;
    });

    const totalCalls = filtered.reduce((acc, m) => acc + m.totalCalls, 0);
    const totalSuccess = filtered.reduce((acc, m) => acc + m.successCalls, 0);

    const sorted = [...filtered].sort((a, b) => {
      if (criteria === "success") {
        const rateA = a.totalCalls > 0 ? a.successCalls / a.totalCalls : 0;
        const rateB = b.totalCalls > 0 ? b.successCalls / b.totalCalls : 0;
        return rateB - rateA;
      }
      if (criteria === "latency") {
        return b.avgDurationMs - a.avgDurationMs;
      }
      return b.totalCalls - a.totalCalls;
    });

    const lines = sorted.slice(0, 12).map((m, idx) => {
      const ratio = totalCalls > 0 ? ((m.totalCalls / totalCalls) * 100).toFixed(1) : "0.0";
      const okRate = m.totalCalls > 0 ? ((m.successCalls / m.totalCalls) * 100).toFixed(1) : "미수집";
      return `${idx + 1}. \`/${m.commandName}\` — **${m.totalCalls}회** (${ratio}%) | 성공률: ${okRate}% | 평균 ${m.avgDurationMs}ms`;
    });

    const statusSummary =
      metrics.length === 0
        ? "미수집 (수집된 명령어 실행 이력이 아직 없습니다)"
        : filtered.length === 0
        ? "0건 (선택한 기간 내 실행된 명령어가 없습니다)"
        : `총 **${totalCalls.toLocaleString()}회** (성공 ${totalSuccess.toLocaleString()} / 실패 ${(totalCalls - totalSuccess).toLocaleString()})`;

    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.SORA} 개발자 전용 명령어 통계\n• **집계 기간:** \`${period}\` | **정렬 기준:** \`${criteria}\`\n• **전체 집계:** ${statusSummary}\n• **조회 시각:** <t:${Math.floor(now / 1000)}:F>\n\n### 세부 내역\n${lines.length > 0 ? lines.join("\n") : "해당 조건의 기록이 없습니다."}`
        ),
        ComponentsV2Builder.separator(true, 1),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.emojiButton("RELOAD", `dev_stats_refresh_${period}_${criteria}`)
        ),
      ],
      0x5865f2
    );
    await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
  },
};
