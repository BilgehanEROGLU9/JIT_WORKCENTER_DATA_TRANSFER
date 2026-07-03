const express = require("express");
const router = express.Router();
const db = require("../models");
const net = require("net");
const moment = require("moment");
const async = require("async");
const fs = require("fs");

router.get("/getBekleyenKasaList", async function (req, res) {
  try {
    let data = await db.jitDB.query("select * from cassa_status where st = 0", {
      type: db.Sequelize.QueryTypes.SELECT,
    });

    res.json(data);
  } catch (err) {
    res.status(400).json(err.message || err);
    console.error(err.message || err);
  }
});


router.get("/getbarcode/:dtg_id", async function (req, res) {
  try {
    let dtg_id = req.params.dtg_id;

    let data_jit = await db.jitDB.query("select num_seq,ISEMRI_NO,uretim_ok from coda_linea where dtg_id = :dtg", {
      type: db.Sequelize.QueryTypes.SELECT,
      replacements: {
        dtg: dtg_id
      },
    });

    let data_hat = await db.hatDB.query("select HAT_ST from HAT_JIT_TABLE where ISEMRI = :ISEMRI_NO", {
      type: db.Sequelize.QueryTypes.SELECT,
      replacements: {
        ISEMRI_NO: data_jit[0].ISEMRI_NO
      },
    });


    res.json({ data_jit, data_hat });
  } catch (err) {
    res.status(400).json(err.message || err);
    console.error(err.message || err);
  }
});


let isYeniKasaFunctionRunning = 0;
router.get("/yeniKasa", async function (req, res) {
  if (isYeniKasaFunctionRunning) {
    let message = "Devam eden işlem olduğu için yeni işlem başlatılamıyor...";
    console.error(message);
    res.status(400).json(message);
    return;
  }

  try {
    isYeniKasaFunctionRunning = 1;

    let parcalar = await db.jitDB.query(
      "SELECT x.id, x.dtg_id, x.num_seq FROM coda_linea AS x LEFT JOIN URUN AS y ON y.URUN_KODU = x.cdsg WHERE y.TYPE = 'TAMPON' AND x.punt = 'D'  and tip_rfr = '0' and tip='TAMPON' AND x.ks = 0 AND STR_TO_DATE(dora, '%y%m%d%H%i') > (NOW() - INTERVAL 10 WEEK) order by x.id ASC limit 6",
      {
        type: db.Sequelize.QueryTypes.SELECT,
      }
    );

    if (parcalar.length < 6) {
      throw `Kasa içi miktarı (6 adet) kadar üretim bekleyen parça bulunamadı! Parca Sayisi: ${parcalar.length}`;
    }

    let kasalananSonParca = await db.jitDB.query(
      "SELECT x.cas_id, x.CASSA_NO, y.num_seq FROM cassa_status as x LEFT JOIN cassa_detail as y ON y.cassa_id = x.cas_id ORDER BY y.id desc limit 1",
      {
        type: db.Sequelize.QueryTypes.SELECT,
      }
    );

    kasalananSonParca = kasalananSonParca[0];

    let new_cas_id = Number(kasalananSonParca["cas_id"]) + 1;
    let new_cassa_no = Number(kasalananSonParca["CASSA_NO"]) + 1;
    let new_date_cas_id = Number(moment().format("YYMMDD0000")) + 1;
    let last_num_seq = Number(kasalananSonParca["num_seq"]);

    // yeni güne geçilmiş işe cassa'yı yeniden başlat...
    if (new_cas_id < new_date_cas_id) {
      new_cas_id = new_date_cas_id;
    }

    // cassa_no 99'dan büyük oluyor ise tekrar 1'den başlat...
    if (new_cassa_no > 99) {
      new_cassa_no = 1;
    }

    // kasaya koyulacak 6 adet parca ayarlanıyor...
    let kasaParcalari = parcalar;

    // for (let i = 1; i <= 6; i++) {
    //   last_num_seq = last_num_seq + 1;

    //   // araç sıra numaraları 10000-19998 arasında oluyor...
    //   if (last_num_seq == 19999) {
    //     last_num_seq = 10000;
    //   }

    //   let parca = parcalar.find((a) => a.num_seq == last_num_seq) || {};

    //   kasaParcalari.push({
    //     id: parca.id || 0,
    //     dtg_id: parca.dtg_id || 0,
    //     num_seq: last_num_seq,
    //   });
    // }

    await db.jitDB.query(
      "INSERT INTO cassa_status (cas_id, st,CASSA_NO) VALUES (:cas_id, '0',:cassa_no)",
      {
        type: db.Sequelize.QueryTypes.INSERT,
        replacements: {
          cas_id: new_cas_id,
          cassa_no: new_cassa_no,
        },
      }
    );

    await async.mapSeries(kasaParcalari, async (parca) => {
      await db.jitDB.query(
        "INSERT INTO cassa_detail (cassa_id, dtg_id, num_seq, st) VALUES (:cassa_id, :dtg_id, :num_seq, '0')",
        {
          type: db.Sequelize.QueryTypes.INSERT,
          replacements: {
            cassa_id: new_cas_id,
            dtg_id: parca["dtg_id"],
            num_seq: parca["num_seq"],
          },
        }
      );

      await db.jitDB.query("UPDATE coda_linea SET ks=:cassa where id=:id", {
        type: db.Sequelize.QueryTypes.UPDATE,
        replacements: {
          cassa: new_cas_id,
          id: parca["id"],
        },
      });
    });

    res.json({
      cassa: new_cas_id,
      jobTime: new Date(),
    });
  } catch (err) {
    res.status(400).json(err.message || err);
    console.error(err.message || err);
  } finally {
    isYeniKasaFunctionRunning = 0;
  }
});

let isKasaBasFunctionRunning = 0;
router.get("/kasa_bas/:cas_id", async function (req, res) {
  if (isKasaBasFunctionRunning) {
    let message = "Devam eden işlem olduğu için yeni işlem başlatılamıyor...";
    console.error(message);
    res.status(400).json(message);
    return;
  }

  try {
    isKasaBasFunctionRunning = 1;

    let cas_id = req.params.cas_id;

    const data = await db.jitDB.query(
      "SELECT cassa_detail.dtg_id, cassa_detail.st, IF ( cassa_detail.dtg_id = 0, 'Ekstra Seri', URUN.etch ) AS etch, cassa_detail.num_seq, cassa_status.cassa_no, URUN.URUN_KODU AS cdsg, coda_linea.material as material_canias, cassa_detail.cassa_id, URUN.TAMPON_RENK_KODU AS renk, coda_linea.cha_num FROM cassa_detail LEFT JOIN cassa_status ON cassa_detail.cassa_id = cassa_status.cas_id LEFT JOIN coda_linea ON coda_linea.dtg_id = cassa_detail.dtg_id AND cassa_detail.dtg_id != 0 AND cassa_detail.cassa_id = coda_linea.ks LEFT JOIN URUN ON URUN.URUN_KODU = coda_linea.cdsg WHERE  cassa_id = :cassa_id and tip='TAMPON' ORDER BY cassa_detail.id ASC",
      {
        type: db.Sequelize.QueryTypes.SELECT,
        replacements: {
          cassa_id: cas_id,
        },
      }
    );

    // if (data.length != 6) {
    //   throw "Etiket alabilmek için 6 parça olmalıdır!";
    // }

    let ciktiZamani = moment().format("DD.MM.YYYY HH:mm:ss");

    let template = `
CT~~CD,~CC^~CT~
^XA~TA000~JSN^LT0^MNW^MTD^PON^PMN^LH0,0^JMA^PR3,3~SD15^JUS^LRN^PA0,1,1,0^XZ
^XA^MMT^PW759^LL879^LS0

^FT20,745^GB4,675,4^FS
^FT130,745^GB4,480,4^FS
^FT645,745^GB4,480,4^FS
^FT745,745^GB4,675,4^FS
^FT240,745^GB4,480,4^FS

^FT20,70^GB725,4,4^FS
^FT20,265^GB725,4,4^FS
^FT20,345^GB725,4,4^FS
^FT20,425^GB725,4,4^FS
^FT20,505^GB725,4,4^FS
^FT20,585^GB725,4,4^FS
^FT20,665^GB725,4,4^FS
^FT20,745^GB725,4,4^FS

^FT280,50^A0N,28,28^FB456,1,7,R^FD${ciktiZamani}^FS
^FT30,220^FB700,1,0,C^A0N,140,165^FD${data[0] ? data[0].cassa_no : ""}^FS
^FT550,250^BQN,2,5^FDLA,${"ON-" + (data[0] ? data[0].cassa_no : "")}^FS

^FT27,320^A0N,60,40^FD${data[0] ? data[0].num_seq : ""}^FS
^FT27,400^A0N,60,40^FD${data[1] ? data[1].num_seq : ""}^FS
^FT27,480^A0N,60,40^FD${data[2] ? data[2].num_seq : ""}^FS
^FT27,560^A0N,60,40^FD${data[3] ? data[3].num_seq : ""}^FS
^FT27,640^A0N,60,40^FD${data[4] ? data[4].num_seq : ""}^FS
^FT27,720^A0N,60,40^FD${data[5] ? data[5].num_seq : ""}^FS

^FT137,320^A0N,60,28^FD${data[0] ? data[0].cha_num : ""}^FS
^FT137,400^A0N,60,28^FD${data[1] ? data[1].cha_num : ""}^FS
^FT137,480^A0N,60,28^FD${data[2] ? data[2].cha_num : ""}^FS
^FT137,560^A0N,60,28^FD${data[3] ? data[3].cha_num : ""}^FS
^FT137,640^A0N,60,28^FD${data[4] ? data[4].cha_num : ""}^FS
^FT137,720^A0N,60,28^FD${data[5] ? data[5].cha_num : ""}^FS

^FT250,320^FB400,2^A0N,30,25^FD${data[0] ? data[0].etch : ""}^FS
^FT250,400^FB400,2^A0N,30,25^FD${data[1] ? data[1].etch : ""}^FS
^FT250,480^FB400,2^A0N,30,25^FD${data[2] ? data[2].etch : ""}^FS
^FT250,560^FB400,2^A0N,30,25^FD${data[3] ? data[3].etch : ""}^FS
^FT250,640^FB400,2^A0N,30,25^FD${data[4] ? data[4].etch : ""}^FS
^FT250,720^FB400,2^A0N,30,25^FD${data[5] ? data[5].etch : ""}^FS

^FT650,320^A0N,60,50^FD${data[0] ? data[0].renk : ""}^FS
^FT650,400^A0N,60,50^FD${data[1] ? data[1].renk : ""}^FS
^FT650,480^A0N,60,50^FD${data[2] ? data[2].renk : ""}^FS
^FT650,560^A0N,60,50^FD${data[3] ? data[3].renk : ""}^FS
^FT650,640^A0N,60,50^FD${data[4] ? data[4].renk : ""}^FS
^FT650,720^A0N,60,50^FD${data[5] ? data[5].renk : ""}^FS

^BY3,3,57^FT39,841^BCN,,Y,Y^FD${data[0] ? data[0].cassa_id : ""}^FS
^PQ1,0,1,Y
^XZ
`;

    await print(template).catch(() => {
      throw "Çıktı alınırken hata ile karşılaşıldı!";
    });

    await db.jitDB.query("UPDATE coda_linea SET kasa_date=NOW() where ks=:ks", {
      type: db.Sequelize.QueryTypes.UPDATE,
      replacements: {
        ks: cas_id,
      },
    });

    await db.jitDB.query(
      "UPDATE cassa_status SET st='1' , sent_date= now() WHERE cas_id=:cas_id",
      {
        type: db.Sequelize.QueryTypes.UPDATE,
        replacements: {
          cas_id: cas_id,
        },
      }
    );

    let fileContent = "";
    let fileContent_canias = "";

    data.map((item) => {
      fileContent += item["cdsg"] + "," + item["num_seq"] + "\r\n";
    });

    data.map((item2) => {
      const material = item2["cdsg"] ? item2["cdsg"] : "";
      const numSeq = item2["num_seq"] ? item2["num_seq"] : "";
      const plant = "TAMPON-" + data[0].cassa_id
      fileContent_canias += material + "," + numSeq + "," + plant + "\r\n";
    });


    fs.writeFileSync(
      `C:\\irsaliye2\\TAMPON-${data[0].cassa_id}.txt`,
      fileContent,
      "UTF8"
    );

    try {
      fs.writeFileSync(
        `\\\\IP_ADDRESS\\edi\\TOFAS\\TAMPON-${data[0].cassa_id}.txt`,
        fileContent_canias,
        "UTF8"
      );
    } catch (error) {
      console.error("220 sunucusuna yazılamadı:", error.message);
    }


    res.json({
      cas_id: cas_id,
      jobTime: new Date(),
    });
  } catch (err) {
    res.status(400).json(err.message || err);
    console.error(err.message || err);
  } finally {
    isKasaBasFunctionRunning = 0;
  }
});

async function print(template) {
  try {
    await new Promise((resolve, reject) => {
      const client = net.connect(9100, "IP_ADDRESS", async () => {
        let isSuccess = await client.write(template);

        if (isSuccess) {
          resolve("Çıktı başarıyla alındı.");
        } else {
          reject("Yazıcıya gönderilirken hata ile karşılaşıldı!");
        }

        client.end();
      });

      client.once("error", function (e) {
        reject(e);
      });
    });
  } catch (error) {
    error = error.message || error;
    console.error(error);
    throw error;
  }
}

module.exports = router;
