import {
  ChatInputCommandInteraction,
  SlashCommandBuilder,
  ButtonStyle,
} from "discord.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { PointsService } from "../services/points.js";
import { MediaService } from "../services/media.js";
import { StorageManager } from "../database/storage.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";

export const updownSessions = new Map<string, { target: number; max: number; attempts: number }>();
export const typingSessions = new Map<string, { sentence: string; startTime: number }>();

const SAMPLE_TYPING_SENTENCES = [
  "코하루 코딩 서버에서 함께 성장하는 디스코드 커뮤니티!",
  "TypeScript와 Discord.js로 안정적인 봇을 개발합니다.",
  "간장 공장 공장장은 강 공장장이고 된장 공장 공장장은 장 공장장이다.",
  "내가 그린 기린 그림은 잘 그린 기린 그림이다.",
  "즐거운 디스코드 생활을 위해 규칙을 준수해 주세요.",
];

export const gamesCommands = [
  // 57. /업다운
  {
    data: new SlashCommandBuilder()
      .setName("업다운")
      .setDescription("범위 안의 숫자를 추측하고 업·다운 힌트를 받는 게임입니다.")
      .addIntegerOption((opt) =>
        opt.setName("최대범위").setDescription("최대 숫자 (기본: 100)").setMinValue(10).setMaxValue(1000)
      ),
    async execute(interaction: ChatInputCommandInteraction) {
      const max = interaction.options.getInteger("최대범위") || 100;
      const target = Math.floor(Math.random() * max) + 1;
      updownSessions.set(interaction.user.id, { target, max, attempts: 0 });

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} 업다운 숫자 추측 게임\n1부터 **${max}** 사이의 비밀 숫자를 정했습니다!\n아래 버튼을 눌러 추측할 숫자를 입력하세요.`
          ),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.button("숫자 추측하기", "game_updown_guess", ButtonStyle.Primary),
            ComponentsV2Builder.emojiButton("CANCEL", "cancel_action")
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 58. /타자연습
  {
    data: new SlashCommandBuilder()
      .setName("타자연습")
      .setDescription("제시된 문장을 제한 시간 안에 입력하고 정확도와 타수를 계산합니다."),
    async execute(interaction: ChatInputCommandInteraction) {
      const sentence = SAMPLE_TYPING_SENTENCES[Math.floor(Math.random() * SAMPLE_TYPING_SENTENCES.length)];
      typingSessions.set(interaction.user.id, { sentence, startTime: Date.now() });

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} 타자 속도 테스트\n아래 문장을 정확하고 빠르게 입력해 보세요!\n\n\`\`\`\n${sentence}\n\`\`\``
          ),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.button("문장 입력하기", "game_typing_submit", ButtonStyle.Success)
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 66. /도박 (동전 던지기 GIF)
  {
    data: new SlashCommandBuilder()
      .setName("도박")
      .setDescription("동전 던지기(앞/뒤)로 베팅액의 2배에 도전합니다. (실시간 GIF)")
      .addIntegerOption((opt) => opt.setName("금액").setDescription("베팅할 포인트").setRequired(true).setMinValue(10))
      .addStringOption((opt) =>
        opt
          .setName("선택")
          .setDescription("앞면 또는 뒷면")
          .setRequired(true)
          .addChoices({ name: "앞면 (HEADS)", value: "heads" }, { name: "뒷면 (TAILS)", value: "tails" })
      ),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const bet = interaction.options.getInteger("금액", true);
      const choice = interaction.options.getString("선택", true);
      const userRec = PointsService.getUserRecord(interaction.guild.id, interaction.user.id);

      if (userRec.points < bet) {
        await interaction.reply({ content: `포인트가 부족합니다. (보유: ${userRec.points.toLocaleString()}P)`, ephemeral: true });
        return;
      }

      const isHeads = Math.random() < 0.5;
      const win = (choice === "heads" && isHeads) || (choice === "tails" && !isHeads);
      const newBalance = PointsService.addPoints(interaction.guild.id, interaction.user.id, win ? bet : -bet).points;
      const gif = MediaService.generateCoinflipGif(isHeads);

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${win ? EMOJI_STRINGS.CHECK : EMOJI_STRINGS.CANCEL} 동전 던지기 — ${win ? "승리!" : "패배"}\n• **결과:** ${isHeads ? "앞면 (HEADS)" : "뒷면 (TAILS)"}\n• **변동:** ${win ? `+${bet.toLocaleString()}P` : `-${bet.toLocaleString()}P`}\n• **현재 잔액:** **${newBalance.toLocaleString()}P**`
          ),
          ComponentsV2Builder.mediaGallery([{ url: "attachment://coinflip.gif" }]),
        ],
        win ? 0x57f287 : 0xed4245
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, false, [gif]));
    },
  },

  // 67. /돌림판 (실시간 돌아가는 GIF)
  {
    data: new SlashCommandBuilder()
      .setName("돌림판")
      .setDescription("실시간으로 회전하는 행운의 돌림판 GIF를 돌려 배당을 획득합니다!")
      .addIntegerOption((opt) => opt.setName("금액").setDescription("베팅할 포인트").setRequired(true).setMinValue(10)),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const bet = interaction.options.getInteger("금액", true);
      const userRec = PointsService.getUserRecord(interaction.guild.id, interaction.user.id);

      if (userRec.points < bet) {
        await interaction.reply({ content: `포인트가 부족합니다. (보유: ${userRec.points.toLocaleString()}P)`, ephemeral: true });
        return;
      }

      const labels = ["0X", "0.5X", "1X", "1.5X", "2X", "3X", "5X", "0X"];
      const mults = [0, 0.5, 1, 1.5, 2, 3, 5, 0];
      const weights = [20, 20, 20, 15, 12, 6, 2, 5];
      const totalW = weights.reduce((a, b) => a + b, 0);
      let r = Math.random() * totalW;
      let winIdx = 0;
      for (let i = 0; i < weights.length; i++) {
        r -= weights[i];
        if (r <= 0) {
          winIdx = i;
          break;
        }
      }

      const mult = mults[winIdx];
      const payout = Math.round(bet * mult);
      const net = payout - bet;
      const newBalance = PointsService.addPoints(interaction.guild.id, interaction.user.id, net).points;
      const gif = MediaService.generateWheelGif(winIdx, labels);

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} 행운의 돌림판 결과: **${labels[winIdx]}**\n• **베팅액:** ${bet.toLocaleString()}P\n• **획득액:** ${payout.toLocaleString()}P (${net >= 0 ? `+${net.toLocaleString()}P` : `${net.toLocaleString()}P`})\n• **현재 잔액:** **${newBalance.toLocaleString()}P**`
          ),
          ComponentsV2Builder.mediaGallery([{ url: "attachment://wheel.gif" }]),
        ],
        net > 0 ? 0x57f287 : net === 0 ? 0xfee75c : 0xed4245
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, false, [gif]));
    },
  },

  // 68. /슬롯머신 (GIF)
  {
    data: new SlashCommandBuilder()
      .setName("슬롯머신")
      .setDescription("3릴 슬롯머신 GIF를 돌려 대박 배당을 노립니다.")
      .addIntegerOption((opt) => opt.setName("금액").setDescription("베팅할 포인트").setRequired(true).setMinValue(10)),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const bet = interaction.options.getInteger("금액", true);
      const userRec = PointsService.getUserRecord(interaction.guild.id, interaction.user.id);
      if (userRec.points < bet) {
        await interaction.reply({ content: `포인트가 부족합니다. (보유: ${userRec.points.toLocaleString()}P)`, ephemeral: true });
        return;
      }

      const symbols = ["777", "BAR", "GEM", "STR", "BEL", "CHR"];
      const r1 = symbols[Math.floor(Math.random() * symbols.length)];
      const r2 = symbols[Math.floor(Math.random() * symbols.length)];
      const r3 = symbols[Math.floor(Math.random() * symbols.length)];

      let mult = 0;
      if (r1 === r2 && r2 === r3) mult = r1 === "777" ? 10 : 5;
      else if (r1 === r2 || r2 === r3 || r1 === r3) mult = 1.5;

      const payout = Math.round(bet * mult);
      const net = payout - bet;
      const newBalance = PointsService.addPoints(interaction.guild.id, interaction.user.id, net).points;
      const gif = MediaService.generateSlotGif([r1, r2, r3], mult >= 1.5);

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} 슬롯머신 — \`[ ${r1} | ${r2} | ${r3} ]\`\n• **결과:** ${mult > 0 ? `${mult}배 당첨!` : "꽝"}\n• **순손익:** ${net >= 0 ? `+${net.toLocaleString()}P` : `${net.toLocaleString()}P`}\n• **현재 잔액:** **${newBalance.toLocaleString()}P**`
          ),
          ComponentsV2Builder.mediaGallery([{ url: "attachment://slot.gif" }]),
        ],
        net > 0 ? 0x57f287 : 0xed4245
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, false, [gif]));
    },
  },

  // 69. /러시안룰렛 (GIF)
  {
    data: new SlashCommandBuilder()
      .setName("러시안룰렛")
      .setDescription("6발 약실 중 1발이 장전된 러시안 룰렛! 생존 시 베팅액의 1.5배를 획득합니다. (GIF)")
      .addIntegerOption((opt) => opt.setName("금액").setDescription("베팅할 포인트").setRequired(true).setMinValue(10)),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const bet = interaction.options.getInteger("금액", true);
      const userRec = PointsService.getUserRecord(interaction.guild.id, interaction.user.id);
      if (userRec.points < bet) {
        await interaction.reply({ content: `포인트가 부족합니다. (보유: ${userRec.points.toLocaleString()}P)`, ephemeral: true });
        return;
      }

      const chamber = Math.floor(Math.random() * 6);
      const bang = chamber === 0;
      const net = bang ? -bet : Math.round(bet * 0.5);
      const newBalance = PointsService.addPoints(interaction.guild.id, interaction.user.id, net).points;
      const gif = MediaService.generateRouletteGif(bang, chamber);

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${bang ? EMOJI_STRINGS.EXCLAMATION : EMOJI_STRINGS.CHECK} 러시안 룰렛 — ${bang ? "탕!! 패배" : "철컥... 생존!"}\n• **변동:** ${net >= 0 ? `+${net.toLocaleString()}P` : `${net.toLocaleString()}P`}\n• **현재 잔액:** **${newBalance.toLocaleString()}P**`
          ),
          ComponentsV2Builder.mediaGallery([{ url: "attachment://roulette.gif" }]),
        ],
        bang ? 0xed4245 : 0x57f287
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, false, [gif]));
    },
  },

  // 70. /복권
  {
    data: new SlashCommandBuilder()
      .setName("복권")
      .setDescription("100P를 사용해 즉석 복권을 긁습니다."),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const cost = 100;
      const userRec = PointsService.getUserRecord(interaction.guild.id, interaction.user.id);
      if (userRec.points < cost) {
        await interaction.reply({ content: `복권 구매 비용(${cost}P)이 부족합니다.`, ephemeral: true });
        return;
      }

      const roll = Math.random();
      let reward = 0;
      let grade = "꽝";
      if (roll < 0.02) { reward = 2000; grade = "1등 당첨! (2,000P)"; }
      else if (roll < 0.1) { reward = 500; grade = "2등 당첨! (500P)"; }
      else if (roll < 0.35) { reward = 150; grade = "3등 당첨! (150P)"; }

      const net = reward - cost;
      const newBalance = PointsService.addPoints(interaction.guild.id, interaction.user.id, net).points;

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${reward > 0 ? EMOJI_STRINGS.CHECK : EMOJI_STRINGS.CANCEL} 즉석 복권 결과: **${grade}**\n• **순수익:** ${net >= 0 ? `+${net}P` : `${net}P`}\n• **현재 잔액:** **${newBalance.toLocaleString()}P**`
          ),
        ],
        reward > 0 ? 0x57f287 : 0x747f8d
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container));
    },
  },

  // 71. /아르바이트 (GIF + 실시간 동기화 셀렉트/버튼)
  {
    data: new SlashCommandBuilder()
      .setName("아르바이트")
      .setDescription("직종을 선택해 아르바이트를 수행하고 포인트를 획득합니다. (실시간 GIF)"),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const data = StorageManager.getGuildData(interaction.guild.id);
      const userRec = PointsService.getUserRecord(interaction.guild.id, interaction.user.id);
      const cooldownMs = (data.economy?.workCooldownMinutes ?? 60) * 60 * 1000;

      if (userRec.lastWorkAt && Date.now() - new Date(userRec.lastWorkAt).getTime() < cooldownMs) {
        const remainMin = Math.ceil((cooldownMs - (Date.now() - new Date(userRec.lastWorkAt).getTime())) / 60000);
        await interaction.reply({ content: `아르바이트 쿨다운 중입니다. 약 **${remainMin}분** 후 다시 시도해 주세요.`, ephemeral: true });
        return;
      }

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} KCS 아르바이트 터미널\n수행할 아르바이트 직종을 선택하면 작업 애니메이션(GIF)과 함께 보상이 지급됩니다.`
          ),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.stringSelect(
              "game_work_select",
              [
                { label: "코딩 디버깅", value: "CODE DEBUGGER", description: "버그 수정 (+120~200P)" },
                { label: "카페 바리스타", value: "CAFE BARISTA", description: "커피 서빙 (+90~160P)" },
                { label: "서버 점검 엔지니어", value: "SERVER OPS", description: "무중단 점검 (+150~240P)" },
                { label: "배달 라이더", value: "DELIVERY RIDER", description: "초고속 배달 (+100~180P)" },
              ],
              "수행할 아르바이트를 선택하세요"
            )
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },
];
