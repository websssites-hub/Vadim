// Бот «Оливье Авиа»: Cloudflare Worker, один файл.
// Привязка: KV (хранилище). Секрет: BOT_TOKEN. Владелец: первый, кто напишет боту с ником OWNER, дальше только его id.
// Правило Telegram: цифровые товары внутри бота продаются только за звёзды. Реквизиты карты бот не отправляет.
const SITE = 'https://websssites-hub.github.io/Vadim/2027/';
const ORIGIN = 'https://websssites-hub.github.io';
const OWNER = 'vadia328';
const HUMAN = '@Vadia328';
const CLASS = { b: ['Бизнес', 9, 150], j: ['Первый', 15, 250], g: ['Вся компания', 29, 480] }; // название, BYN, звёзды
const PER_BYN = 17; // звёзд за 1 BYN для «назови самолёт»

const cors = { 'access-control-allow-origin': ORIGIN, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors } });
const cut = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const first = n => cut(n, 28).split(' ')[0] || 'Пассажир';

const pack = o => { let b = ''; new TextEncoder().encode(JSON.stringify(o)).forEach(x => b += String.fromCharCode(x)); return btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unpack = q => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(q.replace(/-/g, '+').replace(/_/g, '/')), x => x.charCodeAt(0))));
const clean = d => ({ n: cut(d.n, 28) || 'Друг', f: cut(d.f, 28), g: cut(d.g, 60), l: cut(d.l, 48), t: cut(d.t, 48), m: d.m ? 1 : 0, c: CLASS[d.c] ? d.c : 'b' });

const api = async (env, method, body) => {
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return r.json();
};
const say = (env, chat, text, extra = {}) => api(env, 'sendMessage', { chat_id: chat, text, link_preview_options: { is_disabled: true }, ...extra });

// секрет для адреса /hook выводится из токена, отдельно хранить его не нужно
const hookKey = async env => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('hook:' + env.BOT_TOKEN)))].map(x => x.toString(16).padStart(2, '0')).join('');
const adminId = env => env.KV.get('admin');
const isAdmin = async (env, from) => {
  const id = await adminId(env);
  if (id) return id === String(from?.id);
  if (String(from?.username || '').toLowerCase() !== OWNER) return false;
  await env.KV.put('admin', String(from.id)); return true;
};
const tell = async (env, text) => { const id = await adminId(env); if (id) await say(env, id, text); };

const load = async env => (await env.KV.get('state', 'json')) || { total: 0, top: null, flights: [] };
const save = (env, s) => env.KV.put('state', JSON.stringify(s));
// добавить самолёт в общий счёт и на карту
const board = async (env, name, sum, url = '') => {
  const s = await load(env);
  s.total += sum; s.flights.push({ n: name, s: sum }); s.flights = s.flights.slice(-200);
  let star = false;
  if (Date.now() < Date.UTC(2026, 11, 31, 21) && (!s.top || sum >= s.top.s + 5)) { s.top = { n: name, s: sum, url: /^https:\/\//.test(url) ? url : '' }; star = true; }
  await save(env, s); return { s, star };
};

const TERMS = `Условия «Оливье Авиа»\n\n1. Это шуточный цифровой сувенир, не проездной документ.\n2. После оплаты сразу приходит ссылка на билет. Имя появляется на карте сайта.\n3. Если ссылка не открылась или пришла с ошибкой, исправим или вернём звёзды.\n4. Звезду на ёлке держит тот, кто заплатил больше всех. Если сумму перебили, оплата не возвращается.\n\nОплачивая, ты соглашаешься с этими условиями.`;
const HELP = `Вопросы по оплате: ${HUMAN}. Пришли дату платежа и имя пассажира. Поддержка Telegram с этими покупками помочь не сможет.`;

const invoice = async (env, chat, id, o) => {
  if (o.kind == 'plane') {
    return api(env, 'sendInvoice', { chat_id: chat, title: 'Именной самолёт', description: `${o.name} полетит на карте 2027 года. Условия: /terms`, payload: id, currency: 'XTR', provider_token: '', prices: [{ label: 'Самолёт', amount: Math.max(1, Math.round(o.sum * PER_BYN)) }] });
  }
  const c = CLASS[o.d.c];
  return api(env, 'sendInvoice', { chat_id: chat, title: `Билет в 2027, ${c[0]}`, description: `Летит ${o.d.n}. Ссылка придёт сразу после оплаты. Условия: /terms`, payload: id, currency: 'XTR', provider_token: '', prices: [{ label: 'Билет', amount: c[2] }] });
};

async function message(env, m) {
  const chat = m.chat.id, text = m.text || '', admin = await isAdmin(env, m.from);

  if (m.successful_payment) {
    const p = m.successful_payment, id = p.invoice_payload, key = 'pay:' + p.telegram_payment_charge_id;
    if (await env.KV.get(key)) return; // Telegram мог прислать событие повторно
    const o = await env.KV.get('order:' + id, 'json');
    await env.KV.put(key, JSON.stringify({ id, user: m.from.id, stars: p.total_amount, at: Date.now() }));
    if (!o) { await say(env, chat, `Оплата прошла, но заказ не нашёлся. Напиши ${HUMAN}, всё решим.`); await tell(env, `Оплата без заказа: ${p.telegram_payment_charge_id}`); return; }
    if (o.kind == 'plane') {
      const { star } = await board(env, o.name, o.sum, o.url);
      await say(env, chat, `Борт «${o.name}» в воздухе!${star ? ' И звезда на ёлке теперь твоя.' : ''}\n\n${SITE}#map`);
    } else {
      await board(env, first(o.d.n), CLASS[o.d.c][1]);
      await say(env, chat, `Билет готов! Отправь эту ссылку другу:\n\n${SITE}#b=${pack(o.d)}\n\nСамолёт уже на карте: ${SITE}#map`);
    }
    await tell(env, `Оплачено: ${p.total_amount} звёзд, ${o.kind == 'plane' ? 'самолёт ' + o.name : 'билет ' + o.d.n}\nВозврат: /refund ${m.from.id} ${p.telegram_payment_charge_id}`);
    return;
  }

  if (text.startsWith('/start')) {
    const id = text.split(' ')[1];
    const o = id && /^[a-z0-9]{8,32}$/.test(id) ? await env.KV.get('order:' + id, 'json') : null;
    if (o) return invoice(env, chat, id, o);
    if (admin) return say(env, chat, 'Привет, капитан! Я узнал тебя.\n\nПерешли мне текст заказа, и я сделаю ссылку.\n/add Саша 50 https://… добавить самолёт\n/undo убрать последний\n/stat сколько собрано');
    return say(env, chat, 'Привет! Это касса «Оливье Авиа».\n\nСобери билет на сайте, и я сразу пришлю ссылку для друга.', { reply_markup: { inline_keyboard: [[{ text: 'Собрать билет', url: SITE }]] } });
  }
  if (text == '/terms') return say(env, chat, TERMS);
  if (text == '/paysupport' || text == '/support') return say(env, chat, HELP);
  if (text == '/id') return say(env, chat, `Твой id: ${m.from.id}`);

  if (admin) {
    // Оплатили тебе лично: перешли боту текст заказа, он вернёт готовый ответ и кнопку «на карту»
    const code = text.match(/Код:\s*([\w-]{8,2000})/);
    if (code) {
      let d; try { d = clean(unpack(code[1])); } catch { return say(env, chat, 'Код повреждён. Попроси клиента прислать заказ ещё раз.'); }
      const sum = CLASS[d.c][1];
      await say(env, chat, `Билет готов! Отправь эту ссылку другу:\n\n${SITE}#b=${pack(d)}`);
      return say(env, chat, `Добавить «${first(d.n)}» на карту, ${sum} BYN?`, { reply_markup: { inline_keyboard: [[{ text: 'Да, на карту', callback_data: `add|${sum}|${first(d.n)}`.slice(0, 40) }]] } });
    }
    let q;
    if ((q = text.match(/^\/add\s+(.+?)\s+(\d{1,5})(?:\s+(https:\/\/\S+))?$/))) { const { s, star } = await board(env, cut(q[1], 30), +q[2], q[3]); return say(env, chat, `Готово. Собрано ${s.total} BYN${star ? ', звезда у ' + s.top.n : ''}.`); }
    if (text == '/undo') { const s = await load(env), x = s.flights.pop(); if (x) { s.total -= x.s; if (s.top && s.top.n == x.n && s.top.s == x.s) { const b = s.flights.reduce((a, y) => !a || y.s > a.s ? y : a, null); s.top = b && { n: b.n, s: b.s, url: '' }; } await save(env, s); } return say(env, chat, x ? `Убрал «${x.n}», ${x.s} BYN. Осталось ${s.total}.` : 'Убирать нечего.'); }
    if (text == '/stat') { const s = await load(env); return say(env, chat, `Собрано: ${s.total} BYN\nСамолётов: ${s.flights.length}\nЗвезда: ${s.top ? s.top.n + ', ' + s.top.s + ' BYN' : 'свободна'}`); }
    if ((q = text.match(/^\/refund\s+(\d+)\s+(\S+)$/))) { const r = await api(env, 'refundStarPayment', { user_id: +q[1], telegram_payment_charge_id: q[2] }); return say(env, chat, r.ok ? 'Звёзды возвращены. Самолёт убирается отдельно, командой /undo, если он последний.' : 'Не вышло: ' + r.description); }
    if (text == '/help') return say(env, chat, 'Перешли мне текст заказа, и я сделаю ссылку.\n/add Саша 50 https://… добавить самолёт\n/undo убрать последний\n/stat сколько собрано');
  }
  return say(env, chat, `Я умею только оформлять билеты. Собрать свой: ${SITE}\nЖивой человек: ${HUMAN}`);
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (req.method == 'OPTIONS') return new Response(null, { headers: cors });
    if (u.pathname == '/flights') return json(await load(env));

    if (u.pathname == '/order' && req.method == 'POST') {
      const raw = await req.text(); if (raw.length > 3000) return json({ error: 'big' }, 413);
      let b; try { b = JSON.parse(raw); } catch { return json({ error: 'json' }, 400); }
      const id = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
      const o = b.kind == 'plane'
        ? { kind: 'plane', name: cut(b.name, 30) || 'Без имени', sum: Math.min(5000, Math.max(1, Math.round(+b.sum || 1))), url: /^https:\/\//.test(b.url || '') ? cut(b.url, 200) : '' }
        : { kind: 'ticket', d: clean(b.d || {}) };
      await env.KV.put('order:' + id, JSON.stringify(o), { expirationTtl: 604800 });
      return json({ id });
    }

    if (u.pathname == '/hook' && req.method == 'POST') {
      if (!env.BOT_TOKEN || req.headers.get('x-telegram-bot-api-secret-token') !== await hookKey(env)) return new Response('no', { status: 403 });
      const x = await req.json();
      try {
        if (x.pre_checkout_query) {
          const q = x.pre_checkout_query, ok = !!(await env.KV.get('order:' + q.invoice_payload));
          await api(env, 'answerPreCheckoutQuery', { pre_checkout_query_id: q.id, ok, ...(ok ? {} : { error_message: 'Заказ устарел. Собери билет на сайте ещё раз.' }) });
        } else if (x.callback_query) {
          const q = x.callback_query, p = String(q.data || '').split('|');
          if (p[0] == 'add' && await isAdmin(env, q.from)) {
            const { s } = await board(env, p[2] || 'Пассажир', +p[1] || 0);
            await api(env, 'editMessageText', { chat_id: q.message.chat.id, message_id: q.message.message_id, text: `«${p[2]}» на карте. Собрано ${s.total} BYN.` });
          }
          await api(env, 'answerCallbackQuery', { callback_query_id: q.id });
        } else if (x.message) await message(env, x.message);
      } catch (e) { console.error(e); }
      return new Response('ok');
    }

    // разовая настройка: /setup привязывает бота к этому же адресу, повторный вызов безвреден
    if (u.pathname == '/setup') {
      if (!env.BOT_TOKEN) return json({ ok: false, description: 'Нет BOT_TOKEN' });
      const me = await api(env, 'getMe', {});
      const a = await api(env, 'setWebhook', { url: u.origin + '/hook', secret_token: await hookKey(env), allowed_updates: ['message', 'callback_query', 'pre_checkout_query'] });
      await api(env, 'setMyCommands', { commands: [{ command: 'start', description: 'Собрать билет' }, { command: 'terms', description: 'Условия' }, { command: 'paysupport', description: 'Вопросы по оплате' }] });
      return json({ ok: a.ok, bot: me.result?.username, description: a.description });
    }
    return new Response('Оливье Авиа', { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
};
