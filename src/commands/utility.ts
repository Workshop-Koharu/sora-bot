import {
  ChatInputCommandInteraction,
  SlashCommandBuilder,
  AttachmentBuilder,
  ButtonStyle,
} from "discord.js";
import QRCode from "qrcode";
import jsQR from "jsqr";
import { Jimp } from "jimp";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";

export const stopwatchSessions = new Map<string, { start: number; elapsed: number; running: boolean; laps: number[] }>();

function safeMathEval(expr: string): number {
  const cleaned = expr.replace(/\s+/g, "").replace(/%/g, "/100");
  if (!/^[0-9+\-*/().]+$/.test(cleaned)) {
    throw new Error("허용되지 않은 문자가 포함되어 있습니다. (숫자, +, -, *, /, %, 괄호만 허용)");
  }
  const fn = new Function(`"use strict"; return (${cleaned});`);
  const result = fn();
  if (typeof result !== "number" || !Number.isFinite(result)) {
    throw new Error("유효한 수치 결과가 아닙니다.");
  }
  return result;
}

function factorial(n: number): number {
  if (n < 0 || n > 170) throw new Error("0~170 사이의 정수만 가능합니다.");
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

export const utilityCommands = [
  // 40. /계산기
  {
    data: new SlashCommandBuilder()
      .setName("계산기")
      .setDescription("괄호·사칙연산·백분율을 지원하는 수식 계산")
      .addStringOption((opt) => opt.setName("수식").setDescription("예: (120 + 30) * 10%").setRequired(true)),
    async execute(interaction: ChatInputCommandInteraction) {
      const expr = interaction.options.getString("수식", true);
      try {
        const result = safeMathEval(expr);
        const container = ComponentsV2Builder.container(
          [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SORA} 수식 계산 결과\n• **입력:** \`${expr}\`\n• **결과:** **${result.toLocaleString()}**`)],
          0x5865f2
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
      } catch (err: any) {
        await interaction.reply({ content: `계산 오류: ${err.message}`, ephemeral: true });
      }
    },
  },

  // 41. /단위변환
  {
    data: new SlashCommandBuilder()
      .setName("단위변환")
      .setDescription("길이·무게·온도·부피·속도 단위 변환")
      .addNumberOption((opt) => opt.setName("값").setDescription("변환할 수치").setRequired(true))
      .addStringOption((opt) =>
        opt
          .setName("종류")
          .setDescription("변환 유형")
          .setRequired(true)
          .addChoices(
            { name: "km → mile (길이)", value: "km_mile" },
            { name: "mile → km (길이)", value: "mile_km" },
            { name: "kg → lb (무게)", value: "kg_lb" },
            { name: "lb → kg (무게)", value: "lb_kg" },
            { name: "°C → °F (온도)", value: "c_f" },
            { name: "°F → °C (온도)", value: "f_c" },
            { name: "L → gal (부피)", value: "l_gal" },
            { name: "km/h → m/s (속도)", value: "kmh_ms" }
          )
      ),
    async execute(interaction: ChatInputCommandInteraction) {
      const val = interaction.options.getNumber("값", true);
      const type = interaction.options.getString("종류", true);
      let resText = "";
      switch (type) {
        case "km_mile": resText = `${val} km = **${(val * 0.621371).toFixed(4)} mile**`; break;
        case "mile_km": resText = `${val} mile = **${(val * 1.60934).toFixed(4)} km**`; break;
        case "kg_lb": resText = `${val} kg = **${(val * 2.20462).toFixed(4)} lb**`; break;
        case "lb_kg": resText = `${val} lb = **${(val * 0.453592).toFixed(4)} kg**`; break;
        case "c_f": resText = `${val}°C = **${((val * 9) / 5 + 32).toFixed(2)}°F**`; break;
        case "f_c": resText = `${val}°F = **${(((val - 32) * 5) / 9).toFixed(2)}°C**`; break;
        case "l_gal": resText = `${val} L = **${(val * 0.264172).toFixed(4)} gal**`; break;
        case "kmh_ms": resText = `${val} km/h = **${(val / 3.6).toFixed(4)} m/s**`; break;
      }
      const container = ComponentsV2Builder.container(
        [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SORA} 단위 변환\n${resText}`)],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 42. /진법변환
  {
    data: new SlashCommandBuilder()
      .setName("진법변환")
      .setDescription("2진수·8진수·10진수·16진수 간 숫자 변환")
      .addStringOption((opt) => opt.setName("숫자").setDescription("변환할 숫자").setRequired(true))
      .addIntegerOption((opt) =>
        opt
          .setName("입력진법")
          .setDescription("입력 진법")
          .setRequired(true)
          .addChoices({ name: "2진수", value: 2 }, { name: "8진수", value: 8 }, { name: "10진수", value: 10 }, { name: "16진수", value: 16 })
      ),
    async execute(interaction: ChatInputCommandInteraction) {
      const raw = interaction.options.getString("숫자", true).trim();
      const radix = interaction.options.getInteger("입력진법", true);
      const parsed = parseInt(raw, radix);
      if (Number.isNaN(parsed)) {
        await interaction.reply({ content: "해당 진법에 맞는 올바른 숫자가 아닙니다.", ephemeral: true });
        return;
      }
      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} 진법 변환 결과\n• **2진수:** \`${parsed.toString(2)}\`\n• **8진수:** \`${parsed.toString(8)}\`\n• **10진수:** \`${parsed.toString(10)}\`\n• **16진수:** \`0x${parsed.toString(16).toUpperCase()}\``
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 43. /날짜계산
  {
    data: new SlashCommandBuilder()
      .setName("날짜계산")
      .setDescription("두 날짜 사이의 일수와 지정 날짜 기준 더하기·빼기 계산")
      .addStringOption((opt) => opt.setName("기준날짜").setDescription("YYYY-MM-DD 형식").setRequired(true))
      .addStringOption((opt) => opt.setName("비교날짜").setDescription("두 번째 날짜 (YYYY-MM-DD)"))
      .addIntegerOption((opt) => opt.setName("일수더하기").setDescription("기준 날짜에서 더하거나(+) 뺄(-) 일수")),
    async execute(interaction: ChatInputCommandInteraction) {
      const d1 = new Date(interaction.options.getString("기준날짜", true));
      if (Number.isNaN(d1.getTime())) {
        await interaction.reply({ content: "기준 날짜 형식이 올바르지 않습니다. (예: 2026-12-25)", ephemeral: true });
        return;
      }
      const d2Str = interaction.options.getString("비교날짜");
      const addDays = interaction.options.getInteger("일수더하기");
      const lines: string[] = [];

      if (d2Str) {
        const d2 = new Date(d2Str);
        if (!Number.isNaN(d2.getTime())) {
          const diffDays = Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
          lines.push(`• **두 날짜 차이:** **${Math.abs(diffDays).toLocaleString()}일** (${diffDays >= 0 ? "이후" : "이전"})`);
        }
      }
      if (addDays !== null) {
        const shifted = new Date(d1.getTime() + addDays * 24 * 60 * 60 * 1000);
        lines.push(`• **${addDays >= 0 ? `+${addDays}` : addDays}일 계산:** **${shifted.toISOString().slice(0, 10)}**`);
      }
      if (lines.length === 0) lines.push("비교날짜 또는 일수더하기 옵션을 입력해 주세요.");

      const container = ComponentsV2Builder.container(
        [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SORA} 날짜 계산\n${lines.join("\n")}`)],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 44. /시간대변환
  {
    data: new SlashCommandBuilder()
      .setName("시간대변환")
      .setDescription("입력한 날짜와 시각을 여러 국가 시간대로 변환")
      .addStringOption((opt) => opt.setName("시각").setDescription("YYYY-MM-DD HH:mm (기본: 현재 시각)")),
    async execute(interaction: ChatInputCommandInteraction) {
      const input = interaction.options.getString("시각");
      const d = input ? new Date(input) : new Date();
      if (Number.isNaN(d.getTime())) {
        await interaction.reply({ content: "올바른 날짜/시각 형식을 입력해 주세요.", ephemeral: true });
        return;
      }
      const fmt = (tz: string) => d.toLocaleString("ko-KR", { timeZone: tz, hour12: false });
      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} 글로벌 시간대 변환\n• **서울 (KST):** ${fmt("Asia/Seoul")}\n• **도쿄 (JST):** ${fmt("Asia/Tokyo")}\n• **뉴욕 (EST):** ${fmt("America/New_York")}\n• **런던 (GMT):** ${fmt("Europe/London")}\n• **협정세계시 (UTC):** ${fmt("UTC")}`
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 45. /타임스탬프변환
  {
    data: new SlashCommandBuilder()
      .setName("타임스탬프변환")
      .setDescription("Unix 타임스탬프와 날짜·시간 문자열 상호 변환")
      .addStringOption((opt) => opt.setName("입력").setDescription("Unix 초(숫자) 또는 YYYY-MM-DD HH:mm").setRequired(true)),
    async execute(interaction: ChatInputCommandInteraction) {
      const raw = interaction.options.getString("입력", true).trim();
      let unixSec: number;
      if (/^\d{10,13}$/.test(raw)) {
        unixSec = raw.length === 13 ? Math.floor(Number(raw) / 1000) : Number(raw);
      } else {
        const parsed = Date.parse(raw);
        if (Number.isNaN(parsed)) {
          await interaction.reply({ content: "유효한 타임스탬프 또는 날짜가 아닙니다.", ephemeral: true });
          return;
        }
        unixSec = Math.floor(parsed / 1000);
      }
      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} 타임스탬프 변환\n• **Unix 초:** \`${unixSec}\`\n• **디스코드 태그:** \`<t:${unixSec}:F>\` → <t:${unixSec}:F>\n• **상대 표시:** \`<t:${unixSec}:R>\` → <t:${unixSec}:R>`
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 46. /초읽기
  {
    data: new SlashCommandBuilder()
      .setName("초읽기")
      .setDescription("지정한 시간(초)의 개인 타이머를 실행하고 종료 시 알림을 보냅니다.")
      .addIntegerOption((opt) => opt.setName("초").setDescription("타이머 시간 (3~600초)").setRequired(true).setMinValue(3).setMaxValue(600))
      .addStringOption((opt) => opt.setName("메모").setDescription("타이머 메모")),
    async execute(interaction: ChatInputCommandInteraction) {
      const sec = interaction.options.getInteger("초", true);
      const memo = interaction.options.getString("메모") || "개인 타이머";
      const endUnix = Math.floor((Date.now() + sec * 1000) / 1000);

      const container = ComponentsV2Builder.container(
        [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SORA} 타이머 시작\n• **메모:** ${memo}\n• **종료 예정:** <t:${endUnix}:R> (${sec}초 후)`)],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));

      setTimeout(async () => {
        await interaction.followUp({ content: `⏰ <@${interaction.user.id}> **${memo}** 타이머(${sec}초)가 종료되었습니다!`, ephemeral: true }).catch(() => {});
      }, sec * 1000);
    },
  },

  // 47. /스톱워치
  {
    data: new SlashCommandBuilder()
      .setName("스톱워치")
      .setDescription("시작·일시정지·랩 기록을 제공하는 개인 스톱워치를 엽니다."),
    async execute(interaction: ChatInputCommandInteraction) {
      stopwatchSessions.set(interaction.user.id, { start: Date.now(), elapsed: 0, running: true, laps: [] });
      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} 개인 스톱워치\n• **상태:** 작동 중\n• **경과 시간:** 0.00초\n\n아래 버튼으로 일시정지, 랩 기록, 초기화를 제어할 수 있습니다.`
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
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 48. /d데이
  {
    data: new SlashCommandBuilder()
      .setName("d데이")
      .setDescription("목표 날짜까지 남은 일수와 경과 일수를 계산합니다.")
      .addStringOption((opt) => opt.setName("목표날짜").setDescription("YYYY-MM-DD 형식").setRequired(true))
      .addStringOption((opt) => opt.setName("제목").setDescription("기념일 또는 목표 이름")),
    async execute(interaction: ChatInputCommandInteraction) {
      const targetStr = interaction.options.getString("목표날짜", true);
      const title = interaction.options.getString("제목") || targetStr;
      const target = new Date(targetStr);
      if (Number.isNaN(target.getTime())) {
        await interaction.reply({ content: "날짜 형식이 올바르지 않습니다. (예: 2026-12-31)", ephemeral: true });
        return;
      }
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      target.setHours(0, 0, 0, 0);
      const diff = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      const label = diff > 0 ? `D-${diff}` : diff === 0 ? "D-Day (오늘!)" : `D+${Math.abs(diff)}`;

      const container = ComponentsV2Builder.container(
        [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.KCS} D-Day 계산 결과\n• **목표:** ${title} (${targetStr})\n• **결과:** **${label}**`)],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 49. /확률계산
  {
    data: new SlashCommandBuilder()
      .setName("확률계산")
      .setDescription("독립 사건의 확률과 조합(nCr)·순열(nPr) 계산")
      .addIntegerOption((opt) => opt.setName("n").setDescription("전체 개수 n").setRequired(true).setMinValue(1).setMaxValue(170))
      .addIntegerOption((opt) => opt.setName("r").setDescription("선택 개수 r").setRequired(true).setMinValue(0).setMaxValue(170))
      .addNumberOption((opt) => opt.setName("시행확률").setDescription("단일 성공 확률 % (예: 10)")),
    async execute(interaction: ChatInputCommandInteraction) {
      const n = interaction.options.getInteger("n", true);
      const r = interaction.options.getInteger("r", true);
      const pPct = interaction.options.getNumber("시행확률");
      if (r > n) {
        await interaction.reply({ content: "r은 n보다 클 수 없습니다.", ephemeral: true });
        return;
      }
      const nPr = Math.round(factorial(n) / factorial(n - r));
      const nCr = Math.round(nPr / factorial(r));
      let probLine = "";
      if (pPct !== null) {
        const p = Math.min(1, Math.max(0, pPct / 100));
        const atLeastOne = (1 - Math.pow(1 - p, n)) * 100;
        probLine = `\n• **${n}회 시행 중 1회 이상 성공 확률:** **${atLeastOne.toFixed(4)}%**`;
      }
      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} 확률 · 조합 · 순열 계산\n• **순열 (${n}P${r}):** **${nPr.toLocaleString()}**\n• **조합 (${n}C${r}):** **${nCr.toLocaleString()}**${probLine}`
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 50. /날씨 (Open-Meteo 실시간 API + wttr.in 폴백)
  {
    data: new SlashCommandBuilder()
      .setName("날씨")
      .setDescription("도시를 지정해 Open-Meteo 실시간 날씨와 3일 예보를 조회합니다.")
      .addStringOption((opt) => opt.setName("도시").setDescription("예: 서울, 부산, 도쿄, 뉴욕").setRequired(true)),
    async execute(interaction: ChatInputCommandInteraction) {
      const city = interaction.options.getString("도시", true).trim();
      await interaction.deferReply({ ephemeral: true });

      const wmoLabel = (code: number): string => {
        if (code === 0) return "☀️ 맑음";
        if (code <= 3) return "⛅ 구름 조금/흐림";
        if (code === 45 || code === 48) return "🌫️ 안개";
        if (code >= 51 && code <= 67) return "🌧️ 비/이슬비";
        if (code >= 71 && code <= 77) return "❄️ 눈";
        if (code >= 80 && code <= 82) return "🌦️ 소나기";
        if (code >= 95) return "⛈️ 뇌우";
        return "🌤️ 보통";
      };

      try {
        const geoRes = await fetch(
          `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=ko&format=json`
        );
        const geoJson: any = geoRes.ok ? await geoRes.json() : null;
        const loc = geoJson?.results?.[0];

        if (loc) {
          const forecastRes = await fetch(
            `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}` +
              `&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m` +
              `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3`
          );
          if (forecastRes.ok) {
            const f: any = await forecastRes.json();
            const cur = f.current;
            const daily = f.daily;
            const forecastLines = (daily?.time || []).map((t: string, i: number) =>
              `• **${t}:** ${wmoLabel(daily.weather_code[i])} | 최저 ${daily.temperature_2m_min[i]}°C / 최고 ${daily.temperature_2m_max[i]}°C (강수확률 ${daily.precipitation_probability_max[i] ?? 0}%)`
            );
            const container = ComponentsV2Builder.container(
              [
                ComponentsV2Builder.text(
                  `# ${EMOJI_STRINGS.SORA} ${loc.name}${loc.country ? ` (${loc.country})` : ""} 실시간 날씨\n` +
                    `• **상태:** ${wmoLabel(cur.weather_code)}\n` +
                    `• **현재 기온:** **${cur.temperature_2m}°C** (체감 ${cur.apparent_temperature}°C)\n` +
                    `• **습도:** ${cur.relative_humidity_2m}% | **풍속:** ${cur.wind_speed_10m} km/h | **강수량:** ${cur.precipitation} mm\n\n` +
                    `### 3일 단기 예보\n${forecastLines.join("\n")}`
                ),
              ],
              0x38bdf8
            );
            await interaction.editReply(ComponentsV2Builder.formatMessage(container, true));
            return;
          }
        }

        // Fallback to wttr.in
        const res = await fetch(`https://wttr.in/${encodeURIComponent(city)}?format=j1`);
        if (!res.ok) throw new Error("날씨 API 응답 오류");
        const json: any = await res.json();
        const cur = json.current_condition[0];
        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.SORA} ${city} 현재 날씨\n• **상태:** ${cur.weatherDesc[0].value}\n• **기온:** **${cur.temp_C}°C** (체감 ${cur.FeelsLikeC}°C)\n• **습도:** ${cur.humidity}% | **풍속:** ${cur.windspeedKmph} km/h`
            ),
          ],
          0x5865f2
        );
        await interaction.editReply(ComponentsV2Builder.formatMessage(container, true));
      } catch {
        await interaction.editReply({ content: `'${city}' 날씨 정보를 가져올 수 없습니다. 도시명을 확인해 주세요.` });
      }
    },
  },

  // 51. /환율
  {
    data: new SlashCommandBuilder()
      .setName("환율")
      .setDescription("기준 통화와 대상 통화를 지정해 최신 환율을 계산합니다.")
      .addStringOption((opt) =>
        opt
          .setName("기준통화")
          .setDescription("기준 통화")
          .setRequired(true)
          .addChoices({ name: "USD (미국 달러)", value: "USD" }, { name: "JPY (일본 엔)", value: "JPY" }, { name: "EUR (유로)", value: "EUR" }, { name: "KRW (원)", value: "KRW" })
      )
      .addStringOption((opt) =>
        opt
          .setName("대상통화")
          .setDescription("대상 통화 (기본: KRW)")
          .addChoices({ name: "KRW (원)", value: "KRW" }, { name: "USD (달러)", value: "USD" }, { name: "JPY (엔)", value: "JPY" })
      )
      .addNumberOption((opt) => opt.setName("금액").setDescription("금액 (기본: 1)")),
    async execute(interaction: ChatInputCommandInteraction) {
      const base = interaction.options.getString("기준통화", true);
      const target = interaction.options.getString("대상통화") || "KRW";
      const amount = interaction.options.getNumber("금액") || 1;
      await interaction.deferReply({ ephemeral: true });
      try {
        const res = await fetch(`https://open.er-api.com/v6/latest/${base}`);
        const json: any = await res.json();
        const rate = json.rates[target];
        const total = (amount * rate).toLocaleString(undefined, { maximumFractionDigits: 2 });
        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.SORA} 실시간 환율\n• **변환:** ${amount} ${base} = **${total} ${target}**\n• **적용 환율:** 1 ${base} = ${rate} ${target}`
            ),
          ],
          0x57f287
        );
        await interaction.editReply(ComponentsV2Builder.formatMessage(container, true));
      } catch {
        await interaction.editReply({ content: "환율 조회에 실패했습니다." });
      }
    },
  },

  // 52. /qr생성
  {
    data: new SlashCommandBuilder()
      .setName("qr생성")
      .setDescription("텍스트·URL을 고화질 QR 코드 이미지로 생성합니다.")
      .addStringOption((opt) => opt.setName("내용").setDescription("QR 인코딩할 텍스트/URL").setRequired(true)),
    async execute(interaction: ChatInputCommandInteraction) {
      const text = interaction.options.getString("내용", true);
      const buf = await QRCode.toBuffer(text, { width: 320, margin: 2 });
      const attachment = new AttachmentBuilder(buf, { name: "qrcode.png" });
      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SORA} QR 코드 생성 완료\n• **내용:** \`${text.slice(0, 120)}\``),
          ComponentsV2Builder.mediaGallery([{ url: "attachment://qrcode.png" }]),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true, [attachment]));
    },
  },

  // 53. /qr읽기
  {
    data: new SlashCommandBuilder()
      .setName("qr읽기")
      .setDescription("첨부 이미지에서 QR 코드 내용을 읽어 표시합니다.")
      .addAttachmentOption((opt) => opt.setName("이미지").setDescription("QR 코드 이미지").setRequired(true)),
    async execute(interaction: ChatInputCommandInteraction) {
      const att = interaction.options.getAttachment("이미지", true);
      await interaction.deferReply({ ephemeral: true });
      try {
        const img = await Jimp.read(att.url);
        const qr = jsQR(new Uint8ClampedArray(img.bitmap.data), img.bitmap.width, img.bitmap.height);
        if (!qr) {
          await interaction.editReply({ content: "이미지에서 유효한 QR 코드를 인식하지 못했습니다." });
          return;
        }
        const container = ComponentsV2Builder.container(
          [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.CHECK} QR 코드 인식 완료\n• **내용:**\n\`\`\`\n${qr.data}\n\`\`\``)],
          0x57f287
        );
        await interaction.editReply(ComponentsV2Builder.formatMessage(container, true));
      } catch (err: any) {
        await interaction.editReply({ content: `QR 해석 오류: ${err.message}` });
      }
    },
  },

  // 54. /파일정보
  {
    data: new SlashCommandBuilder()
      .setName("파일정보")
      .setDescription("첨부 파일의 이름·확장자·크기·MIME 유형을 표시합니다.")
      .addAttachmentOption((opt) => opt.setName("파일").setDescription("분석할 파일").setRequired(true)),
    async execute(interaction: ChatInputCommandInteraction) {
      const att = interaction.options.getAttachment("파일", true);
      const ext = att.name.includes(".") ? att.name.split(".").pop()?.toUpperCase() : "없음";
      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SEARCH} 파일 정보 분석\n• **파일명:** \`${att.name}\`\n• **확장자:** \`${ext}\`\n• **크기:** ${(att.size / 1024).toFixed(2)} KB (${att.size.toLocaleString()} bytes)\n• **MIME 유형:** \`${att.contentType || "알 수 없음"}\``
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 55. /이미지정보
  {
    data: new SlashCommandBuilder()
      .setName("이미지정보")
      .setDescription("이미지의 가로·세로·형식·용량 정보를 조회합니다.")
      .addAttachmentOption((opt) => opt.setName("이미지").setDescription("분석할 이미지").setRequired(true)),
    async execute(interaction: ChatInputCommandInteraction) {
      const att = interaction.options.getAttachment("이미지", true);
      if (!att.contentType?.startsWith("image/")) {
        await interaction.reply({ content: "이미지 파일만 분석할 수 있습니다.", ephemeral: true });
        return;
      }
      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SEARCH} 이미지 메타정보\n• **파일명:** \`${att.name}\`\n• **해상도:** **${att.width ?? "?"} × ${att.height ?? "?"} px**\n• **형식:** \`${att.contentType}\`\n• **용량:** ${(att.size / 1024).toFixed(2)} KB`
          ),
          ComponentsV2Builder.mediaGallery([{ url: att.url }]),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 56. /랜덤추첨
  {
    data: new SlashCommandBuilder()
      .setName("랜덤추첨")
      .setDescription("입력한 후보나 지정 역할의 멤버 중 중복 없이 추첨합니다.")
      .addIntegerOption((opt) => opt.setName("인원").setDescription("추첨할 인원/개수 (기본: 1)").setMinValue(1).setMaxValue(20))
      .addStringOption((opt) => opt.setName("후보").setDescription("쉼표(,)로 구분된 후보 목록"))
      .addRoleOption((opt) => opt.setName("역할").setDescription("특정 역할 보유 멤버 중 추첨")),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const count = interaction.options.getInteger("인원") || 1;
      const candidatesStr = interaction.options.getString("후보");
      const role = interaction.options.getRole("역할");

      let pool: string[] = [];
      if (candidatesStr) {
        pool = Array.from(new Set(candidatesStr.split(",").map((s) => s.trim()).filter(Boolean)));
      } else if (role) {
        const fetchedRole = await interaction.guild.roles.fetch(role.id).catch(() => null);
        if (fetchedRole) {
          pool = fetchedRole.members.map((m) => `<@${m.id}>`);
        }
      } else {
        await interaction.reply({ content: "후보 목록 또는 역할 중 하나를 지정해 주세요.", ephemeral: true });
        return;
      }

      if (pool.length === 0) {
        await interaction.reply({ content: "추첨할 대상이 없습니다.", ephemeral: true });
        return;
      }

      const shuffled = [...pool].sort(() => Math.random() - 0.5);
      const winners = shuffled.slice(0, Math.min(count, pool.length));

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.CHECK} 랜덤 추첨 결과\n• **총 후보:** ${pool.length}명 | **당첨 인원:** ${winners.length}명\n\n### 당첨자\n` +
              winners.map((w, i) => `${i + 1}. **${w}**`).join("\n")
          ),
        ],
        0x57f287
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container));
    },
  },
];
