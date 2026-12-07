import {
  ChatInputCommandInteraction,
  SlashCommandBuilder,
  ButtonStyle,
  TextChannel,
} from "discord.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { StorageManager } from "../database/storage.js";
import { UserManager } from "../database/users.js";
import { PointsService } from "../services/points.js";
import { MediaService } from "../services/media.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";

export interface BlackjackSession {
  guildId: string;
  userId: string;
  bet: number;
  playerCards: number[];
  dealerCards: number[];
}

export const blackjackSessions = new Map<string, BlackjackSession>();
export const pollSessions = new Map<
  string,
  { question: string; options: string[]; votes: Record<string, number> }
>();

export function drawCard(): number {
  const val = Math.floor(Math.random() * 13) + 1;
  return val > 10 ? 10 : val;
}

export function handTotal(cards: number[]): number {
  let total = cards.reduce((a, b) => a + b, 0);
  let aces = cards.filter((c) => c === 1).length;
  while (aces > 0 && total + 10 <= 21) {
    total += 10;
    aces--;
  }
  return total;
}

const BALANCE_TOPICS: Array<[string, string]> = [
  ["평생 라면만 먹기", "평생 밥만 먹기"],
  ["월 500만원 백수", "월 1,000만원 주 6일 야근"],
  ["과거로 시간여행", "미래로 시간여행"],
  ["모기 없는 여름", "추위 없는 겨울"],
  ["내 모든 흑역사 공개", "내 통장 잔고 공개"],
];

export const communityExtraCommands = [
  // 1. /은행
  {
    data: new SlashCommandBuilder()
      .setName("은행")
      .setDescription("은행 계좌에 포인트를 예금하거나 출금하고 잔액을 확인합니다.")
      .addStringOption((opt) =>
        opt
          .setName("동작")
          .setDescription("예금 / 출금 / 조회")
          .setRequired(true)
          .addChoices(
            { name: "잔액 조회", value: "status" },
            { name: "예금하기", value: "deposit" },
            { name: "출금하기", value: "withdraw" }
          )
      )
      .addIntegerOption((opt) => opt.setName("금액").setDescription("예금/출금 금액").setMinValue(1)),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const action = interaction.options.getString("동작", true);
      const amount = interaction.options.getInteger("금액") || 0;
      const data = StorageManager.getGuildData(interaction.guild.id);
      const rec = PointsService.getUserRecord(interaction.guild.id, interaction.user.id);
      rec.bankPoints = rec.bankPoints ?? 0;

      if (action === "deposit") {
        if (amount <= 0 || rec.points < amount) {
          await interaction.reply({ content: `지갑 잔액이 부족하거나 금액이 올바르지 않습니다. (지갑: ${rec.points.toLocaleString()}P)`, ephemeral: true });
          return;
        }
        rec.points -= amount;
        rec.bankPoints += amount;
        data.points[interaction.user.id] = rec;
        StorageManager.saveGuildData(data);
      } else if (action === "withdraw") {
        if (amount <= 0 || rec.bankPoints < amount) {
          await interaction.reply({ content: `은행 잔액이 부족하거나 금액이 올바르지 않습니다. (은행: ${rec.bankPoints.toLocaleString()}P)`, ephemeral: true });
          return;
        }
        rec.bankPoints -= amount;
        rec.points += amount;
        data.points[interaction.user.id] = rec;
        StorageManager.saveGuildData(data);
      }

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.KCS} Sora 디지털 은행\n• **예금주:** <@${interaction.user.id}>\n• **지갑 현금:** **${rec.points.toLocaleString()}P**\n• **은행 예금:** **${rec.bankPoints.toLocaleString()}P**\n• **총 자산:** **${(rec.points + rec.bankPoints).toLocaleString()}P**`
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 2. /일일퀘스트
  {
    data: new SlashCommandBuilder()
      .setName("일일퀘스트")
      .setDescription("오늘의 일일 미션 달성 현황을 확인하고 보너스 포인트를 수령합니다."),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const data = StorageManager.getGuildData(interaction.guild.id);
      const rec = PointsService.getUserRecord(interaction.guild.id, interaction.user.id);
      const today = new Date().toISOString().slice(0, 10);
      if (!data.questProgress) data.questProgress = {};
      const qState = data.questProgress[interaction.user.id];
      const alreadyClaimed = qState?.date === today && qState.claimed;

      const attendedToday = rec.lastAttendanceDate === today;
      const msgOk = (rec.messageCount || 0) >= 5;
      const canClaim = attendedToday && msgOk && !alreadyClaimed;

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} 오늘의 일일 퀘스트 (${today})\n\n` +
              `1. **오늘 출석체크 완료하기** — ${attendedToday ? "완료" : "미완료 (`/출석체크`)"}\n` +
              `2. **서버 채팅 누적 5회 이상 참여** — ${msgOk ? "완료" : `진행 중 (${rec.messageCount || 0}/5)`}\n\n` +
              `• **완료 보상:** +250P & +50 XP\n` +
              `• **수령 상태:** ${alreadyClaimed ? "오늘 보상 수령 완료" : canClaim ? "수령 가능!" : "미션 진행 중"}`
          ),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.button(
              alreadyClaimed ? "수령 완료" : "보상 수령하기 (+250P)",
              "quest_daily_claim",
              canClaim ? ButtonStyle.Success : ButtonStyle.Secondary,
              { disabled: !canClaim }
            )
          ),
        ],
        canClaim ? 0x57f287 : 0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 3. /블랙잭
  {
    data: new SlashCommandBuilder()
      .setName("블랙잭")
      .setDescription("딜러와 21을 겨루는 인터랙티브 카드 블랙잭 게임입니다.")
      .addIntegerOption((opt) => opt.setName("금액").setDescription("베팅 포인트").setRequired(true).setMinValue(10)),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const bet = interaction.options.getInteger("금액", true);
      const rec = PointsService.getUserRecord(interaction.guild.id, interaction.user.id);
      if (rec.points < bet) {
        await interaction.reply({ content: `포인트가 부족합니다. (보유: ${rec.points.toLocaleString()}P)`, ephemeral: true });
        return;
      }

      const playerCards = [drawCard(), drawCard()];
      const dealerCards = [drawCard(), drawCard()];
      blackjackSessions.set(interaction.user.id, {
        guildId: interaction.guild.id,
        userId: interaction.user.id,
        bet,
        playerCards,
        dealerCards,
      });

      const pTotal = handTotal(playerCards);
      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} 블랙잭 테이블 (베팅: ${bet.toLocaleString()}P)\n` +
              `• **내 패:** [${playerCards.join(", ")}] → 합계 **${pTotal}**\n` +
              `• **딜러 패:** [${dealerCards[0]}, ?]\n\n아래 버튼으로 히트(카드 받기) 또는 스탠드(멈추기)를 선택하세요.`
          ),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.button("히트 (Hit)", "bj_hit", ButtonStyle.Primary),
            ComponentsV2Builder.button("스탠드 (Stand)", "bj_stand", ButtonStyle.Success),
            ComponentsV2Builder.emojiButton("CANCEL", "bj_cancel")
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 4. /가위바위보
  {
    data: new SlashCommandBuilder()
      .setName("가위바위보")
      .setDescription("Sora 봇과 포인트 가위바위보 승부를 펼칩니다.")
      .addStringOption((opt) =>
        opt
          .setName("선택")
          .setDescription("가위 / 바위 / 보")
          .setRequired(true)
          .addChoices(
            { name: "가위", value: "scissors" },
            { name: "바위", value: "rock" },
            { name: "보", value: "paper" }
          )
      )
      .addIntegerOption((opt) => opt.setName("금액").setDescription("베팅 포인트 (기본 50P)").setMinValue(10)),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const choice = interaction.options.getString("선택", true);
      const bet = interaction.options.getInteger("금액") || 50;
      const rec = PointsService.getUserRecord(interaction.guild.id, interaction.user.id);
      if (rec.points < bet) {
        await interaction.reply({ content: `포인트가 부족합니다. (보유: ${rec.points.toLocaleString()}P)`, ephemeral: true });
        return;
      }

      const opts = ["scissors", "rock", "paper"] as const;
      const labels: Record<string, string> = { scissors: "가위", rock: "바위", paper: "보" };
      const botChoice = opts[Math.floor(Math.random() * 3)];

      let net = 0;
      let outcome = "무승부";
      if (
        (choice === "scissors" && botChoice === "paper") ||
        (choice === "rock" && botChoice === "scissors") ||
        (choice === "paper" && botChoice === "rock")
      ) {
        net = bet;
        outcome = "승리!";
      } else if (choice !== botChoice) {
        net = -bet;
        outcome = "패배";
      }

      const newBalance = PointsService.addPoints(interaction.guild.id, interaction.user.id, net).points;
      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${net > 0 ? EMOJI_STRINGS.CHECK : net === 0 ? EMOJI_STRINGS.EXCLAMATION : EMOJI_STRINGS.CANCEL} 가위바위보 — ${outcome}\n` +
              `• **나:** ${labels[choice]} vs **Sora:** ${labels[botChoice]}\n` +
              `• **변동:** ${net >= 0 ? `+${net.toLocaleString()}P` : `${net.toLocaleString()}P`}\n` +
              `• **현재 잔액:** **${newBalance.toLocaleString()}P**`
          ),
        ],
        net > 0 ? 0x57f287 : net === 0 ? 0xfee75c : 0xed4245
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container));
    },
  },

  // 5. /투표
  {
    data: new SlashCommandBuilder()
      .setName("투표")
      .setDescription("실시간 득표율 막대그래프가 반영되는 Components V2 투표를 생성합니다.")
      .addStringOption((opt) => opt.setName("주제").setDescription("투표 질문").setRequired(true))
      .addStringOption((opt) => opt.setName("선택1").setDescription("항목 1").setRequired(true))
      .addStringOption((opt) => opt.setName("선택2").setDescription("항목 2").setRequired(true))
      .addStringOption((opt) => opt.setName("선택3").setDescription("항목 3 (선택)"))
      .addStringOption((opt) => opt.setName("선택4").setDescription("항목 4 (선택)")),

    async execute(interaction: ChatInputCommandInteraction) {
      const question = interaction.options.getString("주제", true);
      const options = [
        interaction.options.getString("선택1", true),
        interaction.options.getString("선택2", true),
        interaction.options.getString("선택3"),
        interaction.options.getString("선택4"),
      ].filter((x): x is string => Boolean(x));

      const pollId = `poll_${Date.now()}`;
      pollSessions.set(pollId, { question, options, votes: {} });

      const buttons = options.map((opt, idx) =>
        ComponentsV2Builder.button(`${idx + 1}. ${opt.slice(0, 20)}`, `poll_vote_${pollId}_${idx}`, ButtonStyle.Primary)
      );

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} 실시간 투표: ${question}\n` +
              options.map((o, i) => `**${i + 1}. ${o}** — 0표 (0%)`).join("\n") +
              `\n\n• **총 참여:** 0명 | **개설자:** <@${interaction.user.id}>`
          ),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(...buttons),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container));
    },
  },

  // 6. /밸런스게임
  {
    data: new SlashCommandBuilder()
      .setName("밸런스게임")
      .setDescription("흥미진진한 양자택일 밸런스 게임 투표를 시작합니다.")
      .addStringOption((opt) => opt.setName("질문a").setDescription("직접 입력할 경우 선택 A"))
      .addStringOption((opt) => opt.setName("질문b").setDescription("직접 입력할 경우 선택 B")),

    async execute(interaction: ChatInputCommandInteraction) {
      const customA = interaction.options.getString("질문a");
      const customB = interaction.options.getString("질문b");
      const [a, b] =
        customA && customB
          ? [customA, customB]
          : BALANCE_TOPICS[Math.floor(Math.random() * BALANCE_TOPICS.length)];

      const pollId = `bal_${Date.now()}`;
      pollSessions.set(pollId, { question: "밸런스 게임: 당신의 선택은?", options: [a, b], votes: {} });

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.KCS} 밸런스 게임!\n**1. ${a}** — 0표 (0%)\n**2. ${b}** — 0표 (0%)`
          ),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.button(`A: ${a.slice(0, 22)}`, `poll_vote_${pollId}_0`, ButtonStyle.Primary),
            ComponentsV2Builder.button(`B: ${b.slice(0, 22)}`, `poll_vote_${pollId}_1`, ButtonStyle.Danger)
          ),
        ],
        0xeb459e
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container));
    },
  },

  // 7. /익명전송
  {
    data: new SlashCommandBuilder()
      .setName("익명전송")
      .setDescription("서버 대나무숲 채널(또는 현재 채널)에 익명으로 메시지를 게시합니다.")
      .addStringOption((opt) => opt.setName("내용").setDescription("익명으로 전할 메시지").setRequired(true)),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const content = interaction.options.getString("내용", true).trim();
      const data = StorageManager.getGuildData(interaction.guild.id);
      const targetChId = data.confessionChannelId || interaction.channelId;
      const ch = (await interaction.guild.channels.fetch(targetChId).catch(() => null)) as TextChannel | null;
      if (!ch || !ch.isTextBased()) {
        await interaction.reply({ content: "메시지를 보낼 채널을 찾을 수 없습니다.", ephemeral: true });
        return;
      }

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} 익명 대나무숲 메시지\n\n${content}\n\n• **전송 시각:** <t:${Math.floor(Date.now() / 1000)}:R>`
          ),
        ],
        0x747f8d
      );
      await ch.send(ComponentsV2Builder.formatMessage(container));
      await interaction.reply({ content: `${EMOJI_STRINGS.CHECK} <#${ch.id}> 에 익명 메시지를 전송했습니다.`, ephemeral: true });
    },
  },

  // 8. /내정보
  {
    data: new SlashCommandBuilder()
      .setName("내정보")
      .setDescription("나의 레벨, 경험치, 포인트, 은행 잔고, 출석, 인증 상태를 한눈에 확인합니다."),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const rec = PointsService.getUserRecord(interaction.guild.id, interaction.user.id);
      const globalUser = UserManager.getUser(interaction.user.id);
      const level = rec.level || 1;
      const xp = rec.xp || 0;
      const nextXp = level * 100;

      const card = await MediaService.generateRankCardPng({
        username: interaction.user.username,
        level,
        xp,
        nextXp,
        rank: 1,
        points: rec.points,
      });

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} 내 통합 프로필 (<@${interaction.user.id}>)\n` +
              `• **레벨:** Lv.${level} (${xp}/${nextXp} XP)\n` +
              `• **지갑 / 은행:** ${rec.points.toLocaleString()}P / ${(rec.bankPoints || 0).toLocaleString()}P\n` +
              `• **연속 출석:** ${rec.attendanceStreak}일 | **생일:** ${rec.birthday || "미등록"}\n` +
              `• **글로벌 인증:** 휴대폰(${globalUser.verification.phoneVerified ? "완료" : "미인증"}) · 이메일(${globalUser.verification.emailVerified ? "완료" : "미인증"})`
          ),
          ComponentsV2Builder.mediaGallery([{ url: "attachment://rank.png" }]),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true, [card]));
    },
  },
];
