/**
 * Egern: t.me → 第三方 Telegram 客户端重定向（在 IBL3ND 原版基础上增加 ALinkgram 与自定义 scheme）
 *
 * - 客户端选择通过模块 env_schema 写入模块级 env，脚本读取 ctx.env.CLIENT
 * - 填写了 ctx.env.CUSTOM_SCHEME 时优先使用它（只填 scheme 名，不带 ://）
 */

const SCHEME = {
  Telegram: "tg",
  Nagram: "na",
  Swiftgram: "sg",
  Turrit: "turrit",
  iMe: "ime",
  Nicegram: "ng",
  Lingogram: "lingo",
  Regram: "regram",
  // ⚠️ ALinkgram 的 URL scheme 我没能从公开资料里确认，这里先按 app 名假设为 alinkgram。
  // 如果跳转无效，在模块设置的「自定义 scheme」里填入正确值即可（优先级更高）。
  ALinkgram: "alinkgram",
};

function qval(qs, key) {
  if (!qs) return "";
  const re = new RegExp(
    "(?:^|&)" + key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "=([^&]*)",
  );
  const m = qs.match(re);
  return m ? decodeURIComponent(m[1]) : "";
}

function deeplink(s, path, qs) {
  const p = path.split("/").filter(Boolean);
  if (!p[0]) return "";

  if (p[0][0] === "+") {
    return `${s}://join?invite=${encodeURIComponent(p[0].slice(1))}`;
  }
  if (p[0] === "joinchat" && p[1]) {
    return `${s}://join?invite=${encodeURIComponent(p[1])}`;
  }
  if (p[0] === "addstickers" && p[1]) {
    return `${s}://addstickers?set=${encodeURIComponent(p[1])}`;
  }
  if (p[0] === "share" && p[1] === "url") {
    return `${s}://msg_url?url=${encodeURIComponent(qval(qs, "url"))}&text=${encodeURIComponent(qval(qs, "text"))}`;
  }
  if (p[1] && /^\d+$/.test(p[1])) {
    return `${s}://resolve?domain=${encodeURIComponent(p[0])}&post=${encodeURIComponent(p[1])}`;
  }
  return `${s}://resolve?domain=${encodeURIComponent(p[0])}`;
}

export default async function (ctx) {
  const url = ctx.request.url;
  const m = url.match(/^https?:\/\/(?:t\.me|telegram\.me)\/(.+)$/i);
  if (!m) return;

  const env = ctx.env || {};
  const client = String(env.CLIENT || "Telegram").trim();

  // 自定义 scheme 优先；只接受合法的 scheme 名，避免写成 "xxx://" 之类
  let custom = String(env.CUSTOM_SCHEME || "").trim().replace(/:\/*$/, "");
  if (custom && !/^[a-z][a-z0-9+.\-]*$/i.test(custom)) {
    console.log("[TgRedirect] CUSTOM_SCHEME 格式不合法，已忽略：" + custom);
    custom = "";
  }

  if (!custom && client === "Telegram") return;

  const scheme = custom || SCHEME[client] || "tg";

  let tail = m[1];
  if (tail.startsWith("s/")) tail = tail.slice(2);

  const qi = tail.indexOf("?");
  const path = qi < 0 ? tail : tail.slice(0, qi);
  const qs = qi < 0 ? "" : tail.slice(qi + 1);

  const loc = deeplink(scheme, path, qs);
  if (!loc) return;

  return ctx.respond({
    status: 302,
    headers: {
      Location: loc,
      "Cache-Control": "no-store, no-cache",
    },
    body: "",
  });
}
