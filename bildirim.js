/* © 2026 Koray Kubilay. Tüm hakları saklıdır. Çalışma hatırlatması; servis çalışanı bu dosyayı içe alır (vite.config.ts → importScripts).
   Kayıt telefonda durur ("concierge-bildirim" ön belleği, src/bildirim.ts yazar). Metni telefon seçer; sunucudan gelen sinyal boştur. */
(function (self) {
  "use strict";
  var DEPO = "concierge-bildirim", KAYIT = "bildirim-kayit.json", ETIKET = "concierge-hatirlatma";
  function iki(n) { return (n < 10 ? "0" : "") + n; }
  function gunMetni(t) { return t.getFullYear() + "-" + iki(t.getMonth() + 1) + "-" + iki(t.getDate()); }
  function gunNo(g) { var p = String(g).split("-"); return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 864e5); }

  /* Haftada en çok 3, iki bildirim arası en az 2 gün; bugün girene gitmez; 4 hatırlatmaya rağmen girmeyene haftada 1. Ders ve gece saatinde sessiz gelir. */
  function karar(k, t) {
    if (!k || !k.acik) return { goster: false, neden: "kapali" };
    var bugun = gunNo(gunMetni(t)), liste = (k.gonderilen || []).filter(function (g) { var f = bugun - gunNo(g); return f >= 0 && f < 60; }), son = liste.length ? bugun - gunNo(liste[liste.length - 1]) : 99;
    if (k.sonGiris && gunNo(k.sonGiris) >= bugun) return { goster: false, neden: "bugun-girdi" };
    var cevapsiz = liste.filter(function (g) { return !k.sonGiris || gunNo(g) > gunNo(k.sonGiris); }).length;
    if (son < (cevapsiz >= 4 ? 7 : 2)) return { goster: false, neden: "yakin" };
    if (liste.filter(function (g) { return bugun - gunNo(g) < 7; }).length >= 3) return { goster: false, neden: "hafta-doldu" };
    return { goster: true, sessiz: sessizMi(t) };
  }
  function sessizMi(t) { var s = t.getHours(), g = t.getDay(), tatil = g === 0 || g === 6; return s < (tatil ? 11 : 16) || s >= 21; }

  function metin(k, t) {
    var bugun = gunNo(gunMetni(t)), vade = ((k && k.vadeler) || []).filter(function (v) { return gunNo(v) <= bugun; }).length, sinif = k && k.sinif === 10 ? 10 : 9;
    var havuz = [
      { baslik: "Otel bu gece sende", govde: "Pencereler yanmaya başladı. Bir vardiya oyna.", hedef: "vardiya/index.html#uygulama=" + sinif },
      { baslik: "Günün 5 sorusu hazır", govde: "Bugünün soruları yarın değişiyor.", hedef: "#/meydan" },
      { baslik: "Bugünkü görevin masada", govde: "Kısa bir ders, kaldığın yerden.", hedef: "#/" }
    ];
    if (vade > 0) havuz.unshift({ baslik: vade + " kart seni bekliyor", govde: "Unutmadan bir kez daha bak.", hedef: "#/tekrar" });
    return havuz[(k && k.gonderilen ? k.gonderilen.length : 0) % havuz.length];
  }

  self.CONCIERGE_BILDIRIM = { karar: karar, metin: metin, gunMetni: gunMetni };
  if (!self.registration || !self.addEventListener) return;

  function adres() { return new URL(KAYIT, self.registration.scope).href; }
  function oku() { return caches.open(DEPO).then(function (c) { return c.match(adres()); }).then(function (y) { return y ? y.json() : null; }).catch(function () { return null; }); }
  function yaz(k) { return caches.open(DEPO).then(function (c) { return c.put(adres(), new Response(JSON.stringify(k), { headers: { "Content-Type": "application/json" } })); }).catch(function () {}); }
  function goster(k, t, sessiz) {
    var m = metin(k, t), g = gunMetni(t);
    return self.registration.showNotification(m.baslik, { body: m.govde, tag: ETIKET, icon: "simge-192.png", lang: "tr", silent: sessiz, renotify: !sessiz, data: { hedef: m.hedef } }).then(function () {
      if (!k) return undefined;
      var l = k.gonderilen || []; if (l[l.length - 1] !== g) l = l.concat(g).slice(-20);
      return yaz(Object.assign({}, k, { gonderilen: l }));
    });
  }
  self.addEventListener("periodicsync", function (e) {
    if (e.tag !== ETIKET) return;
    e.waitUntil(oku().then(function (k) { var t = new Date(), d = karar(k, t); return d.goster ? goster(k, t, d.sessiz) : undefined; }));
  });
  /* Sunucu sinyali: tarayıcı her sinyalde bir bildirim gösterilmesini şart koşar, bu yüzden karar aranmaz; sıklığı sunucunun saati belirler */
  self.addEventListener("push", function (e) { e.waitUntil(oku().then(function (k) { return goster(k, new Date(), false); })); });
  self.addEventListener("notificationclick", function (e) {
    e.notification.close();
    var hedef = (e.notification.data && e.notification.data.hedef) || "#/";
    // Dokunmak da "bugün girdi"dir (oyun ayrı sayfadır, uygulamanın kaydını kendisi yazmaz)
    var girdi = oku().then(function (k) { return k ? yaz(Object.assign({}, k, { sonGiris: gunMetni(new Date()) })) : undefined; });
    var acilis = self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (l) {
      // Oyun penceresi iletiyi dinlemez: uygulama penceresi yoksa yenisi açılır, süren vardiya bozulmaz
      var acik = l.filter(function (c) { return c.url.indexOf(self.registration.scope) === 0 && !/\/(vardiya|otelim)\//.test(c.url); })[0];
      if (!acik) return self.clients.openWindow(new URL(hedef, self.registration.scope).href);
      acik.postMessage({ tur: "bildirim-ac", hedef: hedef });
      return acik.focus();
    });
    e.waitUntil(Promise.all([girdi, acilis]));
  });
})(typeof self !== "undefined" ? self : globalThis);
