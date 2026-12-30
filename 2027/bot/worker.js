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
// имена видны всем на карте: мат заменяем нейтральным именем
const BAD = /(^|[^а-яёa-z])((за|на|вы|от|до|у|про|по|разъ?|съ)?[её]б[алнуё]|(на|по|о)?ху[йеёяию](?!дож)|(за|от|рас|с)?пизд|бля(?![а-яё])|бля[дт]|муда[кч]|пид[оа]р|залуп|сук[аи](?![а-яё])|шлюх|fuck|n[i1]gg|cunt|bitch)/i;
const okName = n => BAD.test(String(n).toLowerCase()) ? 'Тайный пассажир' : n;
const first = n => cut(n, 28).split(' ')[0] || 'Пассажир';

const pack = o => { let b = ''; new TextEncoder().encode(JSON.stringify(o)).forEach(x => b += String.fromCharCode(x)); return btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unpack = q => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(q.replace(/-/g, '+').replace(/_/g, '/')), x => x.charCodeAt(0))));
const clean = d => ({ n: cut(d.n, 28) || 'Друг', f: cut(d.f, 28), g: cut(d.g, 60), l: cut(d.l, 48), t: cut(d.t, 48), m: d.m ? 1 : 0, c: CLASS[d.c] ? d.c : 'b' });

const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 20);

const api = async (env, method, body) => {
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return r.json();
};
// если Telegram не примет кнопки, текст со ссылкой всё равно дойдёт
const say = async (env, chat, text, extra = {}) => {
  const b = { chat_id: chat, text, link_preview_options: { is_disabled: true } }, a = await api(env, 'sendMessage', { ...b, ...extra });
  return a.ok || !extra.reply_markup ? a : api(env, 'sendMessage', b);
};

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

// две карты: русская (BYN, ключ state) и английская (USD, ключ state:en)
const key = l => l == 'en' ? 'state:en' : 'state';
const load = async (env, l) => (await env.KV.get(key(l), 'json')) || { total: 0, top: null, flights: [] };
const save = (env, s, l) => env.KV.put(key(l), JSON.stringify(s));
const best = s => { const b = s.flights.reduce((a, y) => !a || y.s > a.s ? y : a, null); return b && { n: b.n, s: b.s, url: '' }; };
// добавить самолёт в общий счёт и на карту
const board = async (env, raw, sum, url = '', l = '') => {
  const en = l == 'en', s = await load(env, l), t = okName(raw), name = en && t != raw ? 'Mystery passenger' : t;
  s.total += sum; s.flights.push({ n: name, s: sum }); s.flights = s.flights.slice(-200);
  let star = false;
  if (Date.now() < (en ? Date.UTC(2027, 0, 1, 8) : Date.UTC(2026, 11, 31, 21)) && sum > 0 && (!s.top || sum >= s.top.s + (en ? 2 : 5))) { s.top = { n: name, s: sum, url: /^https:\/\//.test(url) ? url : '' }; star = true; }
  await save(env, s, l); return { s, star };
};

const TERMS = `Условия «Оливье Авиа»\n\n1. Это шуточный цифровой сувенир, не проездной документ.\n2. После оплаты сразу приходит ссылка на билет. Имя появляется на карте сайта.\n3. Если ссылка не открылась или пришла с ошибкой, исправим или вернём звёзды.\n4. К билету классов Бизнес и Первый даём второй, класса Бизнес, бесплатно. Один раз на заказ.\n5. Звезду на ёлке держит тот, кто заплатил больше всех. Если сумму перебили, оплата не возвращается.\n\nОплачивая, ты соглашаешься с этими условиями.`;
const HELP = `Вопросы по оплате: ${HUMAN}. Пришли дату платежа и имя пассажира. Поддержка Telegram с этими покупками помочь не сможет.`;

const bill = (id, o) => {
  const c = o.kind == 'plane' ? null : CLASS[o.d.c];
  return { title: c ? `Билет в 2027, ${c[0]}` : 'Именной самолёт', description: c ? `Летит ${o.d.n}. Ссылка придёт сразу после оплаты. Условия: /terms` : `${o.name} полетит на карте 2027 года. Условия: /terms`,
    payload: id, currency: 'XTR', provider_token: '', prices: [{ label: c ? 'Билет' : 'Самолёт', amount: c ? c[2] : Math.max(1, Math.round(o.sum * PER_BYN)) }] };
};
const invoice = (env, chat, id, o) => api(env, 'sendInvoice', { chat_id: chat, ...bill(id, o) });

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
      await say(env, chat, `Борт «${okName(o.name)}» в воздухе!${star ? `\n\nЗвезда на ёлке теперь твоя. Хочешь ссылку на ней? Пришли адрес страницы ${HUMAN}.` : ''}`, { reply_markup: { inline_keyboard: [[{ text: 'Увидеть на карте', url: SITE + '#map' }]] } });
    } else {
      await env.KV.put('order:' + id, JSON.stringify(o), { expirationTtl: 5184000 });
      await env.KV.put('paid:' + id, '1', { expirationTtl: 5184000 });
      await board(env, first(o.d.n), CLASS[o.d.c][1]);
      const link = `${SITE}#b=${pack(o.d)}`;
      await say(env, chat, `Билет готов! ${o.d.f ? 'Отправь эту ссылку: ' + o.d.n + ' пройдёт посадку и увидит, что внутри.' : 'Открой ссылку и проходи на посадку.'}\n\n${link}\n\nСамолёт появится на карте в течение минуты.\n\nИ ещё: второй билет для тебя бесплатный. Кого возьмёшь с собой?`, { reply_markup: { inline_keyboard: [
        [{ text: 'Оформить второй бесплатно', url: SITE + '#free=' + id }],
        [{ text: 'Отправить другу', url: 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent('Тебе билет в 2027. Проходи на посадку') }],
        [{ text: 'Самолёт на карте', url: SITE + '#map' }]] } });
    }
    await tell(env, `Оплачено: ${p.total_amount} звёзд, ${o.kind == 'plane' ? 'самолёт ' + o.name : 'билет ' + o.d.n}\nВозврат: /refund ${m.from.id} ${p.telegram_payment_charge_id}`);
    return;
  }

  if (text.startsWith('/start')) {
    const id = text.split(' ')[1];
    const o = id && /^[a-z0-9]{8,32}$/.test(id) ? await env.KV.get('order:' + id, 'json') : null;
    if (o && o.l != 'en') { const i = await invoice(env, chat, id, o); return i.ok ? i : say(env, chat, `Счёт не создался. Напиши ${HUMAN}, оформим вручную.`); }
    if (id) return say(env, chat, 'Этот заказ устарел. Собери билет ещё раз, это минута.', { reply_markup: { inline_keyboard: [[{ text: 'Собрать билет', url: SITE }]] } });
    if (admin) return say(env, chat, 'Привет, капитан! Я узнал тебя.\n\nПерешли мне текст заказа, и я сделаю ссылку.\n/add Саша 50 https://… добавить самолёт\n/del Саша убрать самолёт\n/link https://… ссылка на звезде\n/undo убрать последний\n/stat сколько собрано\nДля английской карты добавь /en, например: /en stat');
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
      let more = '';
      if (d.c != 'g') { // второй билет бесплатно, как и при оплате звёздами
        const id = newId();
        await env.KV.put('order:' + id, JSON.stringify({ kind: 'ticket', d }), { expirationTtl: 5184000 });
        await env.KV.put('paid:' + id, '1', { expirationTtl: 5184000 });
        more = `\n\nВторой билет для тебя бесплатный, оформи его здесь:\n${SITE}#free=${id}`;
      }
      await say(env, chat, `Билет готов! Отправь эту ссылку другу:\n\n${SITE}#b=${pack(d)}${more}`);
      return say(env, chat, `Добавить «${first(d.n)}» на карту, ${sum} BYN?`, { reply_markup: { inline_keyboard: [[{ text: 'Да, на карту', callback_data: `add|${sum}|${first(d.n)}`.slice(0, 40) }]] } });
    }
    let q;
    const l = /^\/en\s/.test(text) ? 'en' : '', cmd = l ? text.replace(/^\/en\s+\/?/, '/') : text, cur = l ? '$' : 'BYN'; // «/en stat», «/en del Sam»: то же для английской карты
    if ((q = cmd.match(/^\/add\s+(.+?)\s+(\d{1,5})(?:\s+(https:\/\/\S+))?$/))) { const { s, star } = await board(env, cut(q[1], 30), +q[2], q[3], l); return say(env, chat, `Готово. Собрано ${s.total} ${cur}${star ? ', звезда у ' + s.top.n : ''}.`); }
    if (cmd == '/undo') { const s = await load(env, l), x = s.flights.pop(); if (x) { s.total -= x.s; if (s.top && s.top.n == x.n && s.top.s == x.s) s.top = best(s); await save(env, s, l); } return say(env, chat, x ? `Убрал «${x.n}», ${x.s} ${cur}. Осталось ${s.total}.` : 'Убирать нечего.'); }
    if ((q = cmd.match(/^\/del\s+(.+)$/))) { const s = await load(env, l), n = q[1].trim().toLowerCase(), i = s.flights.map(x => x.n.toLowerCase()).lastIndexOf(n); if (i < 0) return say(env, chat, `Не нашёл «${q[1]}». Имя нужно точно как на карте.`); const [x] = s.flights.splice(i, 1); s.total -= x.s; if (s.top && s.top.n == x.n && s.top.s == x.s) s.top = best(s); await save(env, s, l); return say(env, chat, `Убрал «${x.n}», ${x.s} ${cur}. Осталось ${s.total}.`); }
    if ((q = cmd.match(/^\/link(?:\s+(https:\/\/\S+))?$/))) { const s = await load(env, l); if (!s.top) return say(env, chat, 'Звезда пока свободна.'); s.top.url = q[1] || ''; await save(env, s, l); return say(env, chat, q[1] ? `Ссылка на звезде: ${q[1]}` : 'Ссылка со звезды убрана.'); }
    if (cmd == '/stat') { const s = await load(env, l); return say(env, chat, `Собрано: ${s.total} ${cur}\nСамолётов: ${s.flights.length}\nЗвезда: ${s.top ? s.top.n + ', ' + s.top.s + ' ' + cur : 'свободна'}`); }
    if ((q = text.match(/^\/refund\s+(\d+)\s+(\S+)$/))) { const r = await api(env, 'refundStarPayment', { user_id: +q[1], telegram_payment_charge_id: q[2] }); return say(env, chat, r.ok ? 'Звёзды возвращены. Самолёт убирается отдельно, командой /undo, если он последний.' : 'Не вышло: ' + r.description); }
    if (text == '/help') return say(env, chat, 'Перешли мне текст заказа, и я сделаю ссылку.\n/add Саша 50 https://… добавить самолёт\n/del Саша убрать самолёт\n/link https://… ссылка на звезде\n/undo убрать последний\n/stat сколько собрано\nДля английской карты добавь /en, например: /en stat');
  }
  return say(env, chat, `Я умею только оформлять билеты. Собрать свой: ${SITE}\nЖивой человек: ${HUMAN}`);
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (req.method == 'OPTIONS') return new Response(null, { headers: cors });
    if (u.pathname == '/flights') return json(await load(env, u.searchParams.get('l')));

    // английская версия: сайт спрашивает, оплачен ли заказ, и получает ссылку
    if (u.pathname == '/ticket') {
      const id = u.searchParams.get('id') || '';
      if (!/^[a-z0-9]{20}$/.test(id) || !(await env.KV.get('paid:' + id))) return json({ paid: false });
      const o = await env.KV.get('order:' + id, 'json');
      return json({ paid: true, ...(o?.d ? { link: `${SITE}${o.l == 'en' ? 'en/' : ''}#b=${pack(o.d)}` } : {}) });
    }

    // второй билет бесплатно: один раз на каждый оплаченный билет, всегда класс Бизнес, на счёт карты не влияет
    if (u.pathname == '/second') {
      let b = {};
      if (req.method == 'POST') { const raw = await req.text(); if (raw.length > 3000) return json({ ok: false }, 413); try { b = JSON.parse(raw) || {}; } catch { return json({ ok: false }, 400); } }
      const id = String(b.id || u.searchParams.get('id') || '');
      const o = /^[a-z0-9]{20}$/.test(id) && await env.KV.get('paid:' + id) ? await env.KV.get('order:' + id, 'json') : null;
      if (!o?.d) return json({ ok: false });
      const to = c => `${SITE}${o.l == 'en' ? 'en/' : ''}#b=${c}`, used = await env.KV.get('two:' + id);
      if (used || req.method != 'POST') return json({ ok: true, ...(used ? { link: to(used) } : {}) });
      if (!cut(b.d?.n, 28)) return json({ ok: false }, 400);
      const d = { ...clean(b.d), c: 'b' }, code = pack(d);
      await env.KV.put('two:' + id, code, { expirationTtl: 5184000 });
      await board(env, first(d.n), 0, '', o.l);
      await tell(env, `Второй билет, бесплатный: ${d.n}. К заказу: ${o.d.n}`);
      return json({ ok: true, link: to(code) });
    }

    // уведомление Payhip об оплате; подпись это sha256 от ключа API
    if (u.pathname == '/payhip' && req.method == 'POST') {
      if (!env.PAYHIP_KEY) return new Response('off', { status: 503 });
      let x; try { x = JSON.parse(await req.text()); } catch { return new Response('json', { status: 400 }); }
      const want = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(env.PAYHIP_KEY.trim())))].map(b => b.toString(16).padStart(2, '0')).join('');
      if (String(x.signature || '').toLowerCase() !== want) return new Response('no', { status: 403 });
      const paid = x.type == 'paid', id = String(x.metadata?.order || x.items?.[0]?.metadata?.order || ''), cents = +x.price || 0, who = cut(x.email, 80);
      const names = cut((x.items || []).map(i => i.product_name).join(', '), 120);
      if (!paid) { await tell(env, `Payhip: ${cut(x.type, 40)}, ${names}, ${who}. Если это возврат, убери самолёт: /en del Имя`); return new Response('ok'); }
      const mark = 'ph:' + cut(x.id, 40);
      if (await env.KV.get(mark)) return new Response('ok'); // повтор от Payhip
      await env.KV.put(mark, '1', { expirationTtl: 2592000 });
      const o = /^[a-z0-9]{20}$/.test(id) ? await env.KV.get('order:' + id, 'json') : null;
      if (!o) { if (/2027|plane/i.test(names)) await tell(env, `Payhip: оплата $${cents / 100} без заказа. ${names}, ${who}. Напиши покупателю, как назвать билет.`); return new Response('ok'); }
      const need = o.kind == 'plane' ? 200 : { b: 500, j: 900 }[o.d.c] || 500;
      const promo = (x.items || []).some(i => i.used_coupon); // купоны создаёт только владелец магазина
      if (!promo && (x.currency != 'USD' || cents < need)) { await tell(env, `Payhip: заказ ${id} оплачен не полностью: ${cents / 100} ${cut(x.currency, 5)} вместо $${need / 100}. ${who}`); return new Response('ok'); }
      const usd = Math.round(cents / 100);
      await env.KV.put('order:' + id, JSON.stringify(o), { expirationTtl: 5184000 });
      await env.KV.put('paid:' + id, '1', { expirationTtl: 5184000 });
      const { star } = usd ? await board(env, o.kind == 'plane' ? o.name : first(o.d.n), usd, '', 'en') : { star: false }; // бесплатный заказ на карту не попадает
      await tell(env, `Payhip: +$${cents / 100}, ${o.kind == 'plane' ? 'самолёт ' + o.name : 'билет ' + o.d.n}${star ? ', забрал звезду' : ''}\n${who}${o.d ? `\nСсылка, если попросит: ${SITE}en/#b=${pack(o.d)}` : ''}`);
      return new Response('ok');
    }

    if (u.pathname == '/order' && req.method == 'POST') {
      const raw = await req.text(); if (raw.length > 3000) return json({ error: 'big' }, 413);
      let b; try { b = JSON.parse(raw); } catch { return json({ error: 'json' }, 400); }
      if (b.kind != 'plane' && b.d?.c == 'g') return json({ error: 'group' }, 400); // групповой билет собирает человек
      const id = newId();
      const o = b.kind == 'plane'
        ? { kind: 'plane', name: cut(b.name, 30) || 'Без имени', sum: Math.min(b.l == 'en' ? 5000 : 588, Math.max(1, Math.round(+b.sum || 1))), url: '' }
        : { kind: 'ticket', d: clean(b.d || {}) };
      if (b.l == 'en') o.l = 'en';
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
      const about = await api(env, 'setMyShortDescription', { short_description: 'Шуточная авиакомпания. Именной билет в 2027 с подарком внутри.' });
      await api(env, 'setMyDescription', { description: 'Рейс 2026 → 2027.\n\nСобери именной билет на сайте, спрячь внутрь подарок и отправь другу. Он пройдёт посадку и увидит, что внутри.\n\nЖми «Старт».' });
      let photo = !!(await env.KV.get('photo'));
      if (!photo) try {
        const img = await fetch(SITE + 'avatar.jpg');
        if (img.ok) {
          const f = new FormData(); f.append('photo', JSON.stringify({ type: 'static', photo: 'attach://a' })); f.append('a', new Blob([await img.arrayBuffer()], { type: 'image/jpeg' }), 'a.jpg');
          photo = (await (await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/setMyProfilePhoto`, { method: 'POST', body: f })).json()).ok; if (photo) await env.KV.put('photo', '1');
        }
      } catch {}
      // самопроверка: Telegram должен согласиться выставить такие счета, сами счета никому не уходят
      const L = 'Ы'.repeat(28), probe = [{ d: { n: L, c: 'b' } }, { d: { n: L, c: 'j' } }, { kind: 'plane', name: L, sum: 1 }, { kind: 'plane', name: L, sum: 588 }], bills = [];
      for (const o of probe) { const q = await api(env, 'createInvoiceLink', bill('selftest', o)); bills.push(q.ok || q.description); }
      const wh = (await api(env, 'getWebhookInfo', {})).result;
      return json({ ok: a.ok, bot: me.result?.username, description: a.description, owner: !!(await adminId(env)), about: about.ok, photo, payhip: !!env.PAYHIP_KEY, bills, waiting: wh?.pending_update_count, lastError: wh?.last_error_message });
    }
    return new Response('Оливье Авиа', { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
};
