const boyahaneVeriToplama = require('./boyahaneVeriToplama');
const delmeBankosuKayitOlustur = require('./delmeBankosuKayitOlustur');
const delmeBankosuKayitOlusturCanias = require('./delmeBankosuKayitOlusturCanias');  // bilgehan canias
const delmeMakinesiVeriToplama = require('./delmeMakinesiVeriToplama');
const kaynakMakinesiVeriToplama = require('./kaynakMakinesiVeriToplama');
const montajBankosuIskartaOlustur = require('./montajBankosuIskartaOlustur');
const montajBankosuKayitOlustur = require('./montajBankosuKayitOlustur');
const montajBankosuKayitOlusturCanias = require('./montajBankosuKayitOlusturCanias'); // bilgehan canias
const tamponUretimDurumuGuncelleme = require('./tamponUretimDurumuGuncelleme');
const jitCreate = require('./jitCreate');
const vwSpoilerKapamaVeriToplama = require('./vwSpoilerKapamaVeriToplama');
const vwSpoilerKapamaVeriToplamaCanias = require('./vwSpoilerKapamaVeriToplamaCanias'); // bilgehan canias
const boyahaneUretimAktarma = require('./boyahaneUretimAktarma')
const tamponJitCreate = require('./tamponJitCreate');
const jitCreateNew = require('./jitCreateNew');
const jitCreateNewTest = require('./jitCreateNewTest');
const vwRlineKapamaVeriToplama = require('./vwRlineKapamaVeriToplama');
require('./caniasSessionRefresh'); // bilgehan jit canias


const starter = setTimeout(() => {
    boyahaneVeriToplama();

    delmeBankosuKayitOlusturCanias(); // bilgehan canias
    delmeMakinesiVeriToplama();
    kaynakMakinesiVeriToplama();
    montajBankosuIskartaOlustur();
    montajBankosuKayitOlusturCanias(); // bilgehan canias
    tamponUretimDurumuGuncelleme();
    //jitCreate();

    vwSpoilerKapamaVeriToplamaCanias(); // bilgehan canias
    boyahaneUretimAktarma();
    //tamponJitCreate();
    //jitCreateNew();
    jitCreateNewTest();
    vwRlineKapamaVeriToplama();


}, 6000);


console.log("********");
console.log("********");
console.log("********");

console.log("CRONJOBS BAŞLATILIYOR");

console.log("********");
console.log("********");
console.log("********");

module.exports = starter;