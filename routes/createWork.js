const express = require("express");
const router = express.Router();
const async = require("async");

const {
  createWorks,
  getStockINFO,
  saveToMontaj,
} = require("../services/works.js");

var Chance = require("chance");

var chance = new Chance();

// SENSOR 07N 000

router.get("/all", async function (req, res) {
  try {
    const stockCodes = [
      "07357769000E",
      "07357769010E",
      "07357769020E",
      "07357770120E",
      "07357770130E",
      "07357770140E",
      "07357769640E",
      "07357769650E",
      "07357769660E",
      "07357768680E",
      "07357768690E",
      "07357768700E",
      "07357768520E",
      "07357768530E",
      "07357768540E",
      "07357765480E",
      "07357765490E",
      "07357765500E",
      "07357767880E",
      "07357767890E",
      "07357767900E",
      "07357767720E",
      "07357767730E",
      "07357767740E",
      "07357767560E",
      "07357767570E",
      "07357767580E",
    ];

    await createTestOrder(stockCodes);

    res.json(`İşlem başarıyla tamamlandı STOK NO: ${stockCodes}`);
  } catch (err) {
    console.error(err);
    res.json(err.toString());
  }
});

router.get("/:stockCode", async function (req, res) {
  try {
    let stockCodes = [req.params.stockCode];

    await createTestOrder(stockCodes);

    res.json(`İşlem başarıyla tamamlandı STOK NO: ${stockCodes}`);
  } catch (err) {
    console.error(err);
    res.json(err.toString());
  }
});

async function createTestOrder(stockCodes) {
  const jit = stockCodes;

  await async.mapSeries(jit, async function (n) {
    let data = await createWorks(n);

    if (!data.length) {
      throw `EES'de stok numarası ile ilişkili işemri oluşturulamadı! STOK NO: ${n}`;
    }

    if (n != data[0]["MAMUL STOKNO"]) {
      throw `Siparişin ürün kodu (${n}) ile işemri stok numarası (${data[0]["MAMUL STOKNO"]}) uyuşmamaktadır! İŞEMRİ: ${data[0]["ISEMRI NO"]}`;
    }

    const stockInfo = await getStockINFO(n);

    const tamponType = stockInfo[0].MLZ_ADI_2.split(" ");
    const ARAC_SIRA_NO =
      n.vehicleSequenceNumber ||
      chance.integer({
        min: 10000,
        max: 19999,
      });
    const ISEMRI_NO = data[0]["ISEMRI NO"];
    const dora = n.dora || "2201010000";
    const HAT_ST = n.banko_transfer == 99 ? 98 : 0;

    await saveToMontaj(
      ARAC_SIRA_NO.toString(),
      ISEMRI_NO,
      dora,
      stockInfo[0].STOKNO,
      stockInfo[0].MLZ_ADI,
      tamponType[0],
      tamponType[1],
      tamponType[2],
      data,
      HAT_ST
    );
  });
}

module.exports = router;
