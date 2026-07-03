const express = require("express");
const router = express.Router();
const tamponUretimDurumuGuncelleme = require("../cronJobs/tamponUretimDurumuGuncelleme");
const { getJitWork, updateJitUretim } = require("../services/works");
const net = require("net");


// Eski yazıcı
const client = new net.Socket();
let connected = 0;

client.on("close", function () {
  console.log("Connection closed");
  connected = 0;
});

client.on("error", function (e) {
  console.log("Connection error", e);
  connected = 0;
});

connectPrinter();

setInterval(connectPrinter, 1000 * 5);

async function connectPrinter() {
  if (!connected) {
    console.log("Connecting");
    connected = 1;
    client.connect(9100, "IP_ADDRESS", function () {
   // client.connect(9100, "IP_ADDRESS", function () {
      console.log("Connected");
      connected = 2;
    });
  }
}

// Yeni yazıcı için socket bağlantısı
const newPrinterClient = new net.Socket();
let newPrinterConnected = 0;


newPrinterClient.on("close", function () {
  console.log("New printer connection closed");
  newPrinterConnected = 0;
});

newPrinterClient.on("error", function (e) {
  console.log("New printer connection error", e);
  newPrinterConnected = 0;
});

connectNewPrinter();

setInterval(connectNewPrinter, 1000 * 5);

// Yeni yazıcıya bağlanma fonksiyonu
async function connectNewPrinter() {
  if (!newPrinterConnected) {
    console.log("Connecting to new printer...");
    newPrinterConnected = 1;

    newPrinterClient.connect(9100,"IP_ADDRESS", function () {
      console.log("Connected to new printer");
      newPrinterConnected = 2;
    });
  }
}


router.get("/jitTamponUretim/:ISEMRI", async function (req, res) {
  try {

   
    let ISEMRI = req.params.ISEMRI;
    let data = await getJitWork(ISEMRI);
    data = data[0];

    if (!data) {
      throw `${ISEMRI} İşemri ile ilişkili sipariş bulunamadı!`;
    }

    await updateJitUretim(data.id);

    let template = `^XA~TA000~JSN^LT0^MNW^MTD^PON^PMN^LH0,0^JMA^PR2,2~SD10^JUS^LRN^CI0^XZ\n ^XA\n ^MMT\n ^PW240\n ^LL0144\n ^LS0\n ^FT124,135^BQN,2,3\n ^FH\\^FDLA,${data.barcodeValue}^FS\n ^FT40,142^A0N,17,17^FH\^F${data.barcodeValue}^FS\n ^FT20,105^ASN,10,10^FH\^FD${data.vehicleSequenceNumber}^FS ^PQ1,0,1,Y^XZ\n`;

    res.json(template);
  } catch (err) {
    res.status(400).json(err.message || err);
    console.error(err.message || err);
  }
});

router.get(["/:ISEMRI/:BARKOD", "/:ISEMRI"], async function (req, res) {
  try {
    console.log("Yoksa Buraya mı girdi.");
    let ISEMRI = req.params.ISEMRI;
    let BARKOD = req.params.BARKOD;
    let data = await getJitWork(ISEMRI);
    data = data[0];

    if (!data) {
      throw `'${ISEMRI}' numaralı iş emri ile ilişkili kayıt bulunamadı!`;
    }

    console.log(data);

    let template = `^XA~TA000~JSN^LT0^MNW^MTD^PON^PMN^LH0,0^JMA^PR6,6~SD10^JUS^LRN^CI28^XZ
    ^XA
    ^MMT
    ^PW759
    ^LL0799
    ^LS0
    ^FO0,0^GFA,76800,76800,00096,:Z64:eJzs2rEJACAMAEEHcRA7999J0F4QbIJE7ge4IimTUiRJkiRd12dc4wO/Bc6+8vl8Pp/P5/P5fD6fz+fz+Xw+n8/n8/mbH33/yu5n3y+fz+fz+Xw+n8/n8/l8Pp/P5/P5fD6fz+fz+Xw+n8/nn/zo/6vsfvb98vl8Pp/P5/P5fD6fz+fz+Xw+n8/n8/l8Pp/P5/P5fD6fz+fz+Xw+n8/nP/YXAAAA///s3NEJACAUAkDaf6lGawahBxm3wH3opyCfz+fz+Xw+n8/n8/l8Pp/P5/P5fD4/9Kf/tdr99n75fD6fz+fz+Xw+n8/n8/l8Pp/P5//nT+8j7X6W/9pp/nw+n8/n8/l8Pp/P5/P5fD6fz+fz+Xw+n3/Ln95P2/32fvl8Pp/P5/P5fD6fz+fz+Xw+n8/n8/l8Pp/P5/P5fD6fz+fz+Xw+/xH/AAAA///t3EEJAAAMAzH/rqegz1EKOQGRcHw+n8/n8/l8Pp/P5/P5fD6fz+fz+Xw+n8/n8/l8Pp/P51f873/pui9JoQP0Fl++:2CDD     
   ^FT22,344^AFN,26,13^FH\^FDTanım :^FS
   ^FT22,76^AFN,26,13^FH\^FDDifuzyon :^FS
   ^FT145,380^FB500,3,10,^AUN,36,20^FH\^FD${data.productDescription}^FS
   ^FT22,175^AUN,26,13^FH\^FD${data.vehicleSequenceNumber}^FS
  ^FT450,175^AUN,26,13^FH\^FDSasi: ^FS
   ^FT560,175^AUN,26,13^FH\^FD${data.cha_num}^FS
   ^FT22,456^AFN,26,13^FH\^FDÜrün Kodu :^FS
   ^FT22,531^AFN,26,13^FH\^FDFirma Kodu :^FS
   ^FT404,531^AFN,26,13^FH\^FDFirma Adı :^FS
   ^FT572,531^AFN,26,13^FH\^FDA-PLAS^FS
   ^FT216,531^AFN,26,13^FH\^FD2000806^FS
   ^FT195,76^AFN,26,13^FH\^FD${data.productionDate}^FS
   ^FT520,664^AFN,52,26^FH\^FDKASA^FS
   ^FT482,717^AFN,52,26^FH\^FDETIKETI^FS
   ^FT195,456^AFN,26,13^FH\^FD${data.stockNumber}^FS
   ^FO130,570^BQN,2,6^FH\\^FDMM,A${data.workOrderNumber}^FS
   ^FT139,775^AFN,26,13^FH\^FD${data.workOrderNumber}^FS
   ^PQ1,0,1,Y^XZ`;

    printVersiyonEtiket(template);

    res.json({
      data: {
        barcode: BARKOD,
        works: ISEMRI,
        printFile: template,
      },
      error: false,
    });

    setTimeout(() => {
      tamponUretimDurumuGuncelleme(
        `${ISEMRI} işemri için PRINT alındıktan sonra tetiklendi.`
      );
    }, 1000);
  } catch (err) {
    res.status(400).json(err.message || err);
    console.error(err.message || err);
  }
});


router.get("/newYazici/:ISEMRI/:BARKOD", async function (req, res) {
  try {
    console.log("Buraya girdi.NewYazici");
    let ISEMRI = req.params.ISEMRI;
    let BARKOD = req.params.BARKOD;
    let data = await getJitWork(ISEMRI);
    data = data[0];

    if (!data) {
      throw `'${ISEMRI}' numaralı iş emri ile ilişkili kayıt bulunamadı!`;
    }

    console.log(data);

    let template = `^XA~TA000~JSN^LT0^MNW^MTD^PON^PMN^LH0,0^JMA^PR6,6~SD10^JUS^LRN^CI28^XZ
    ^XA
    ^MMT
    ^PW759
    ^LL0799
    ^LS0
    ^FO0,0^GFA,76800,76800,00096,:Z64:eJzs2rEJACAMAEEHcRA7999J0F4QbIJE7ge4IimTUiRJkiRd12dc4wO/Bc6+8vl8Pp/P5/P5fD6fz+fz+Xw+n8/n8/mbH33/yu5n3y+fz+fz+Xw+n8/n8/l8Pp/P5/P5fD6fz+fz+Xw+n8/nn/zo/6vsfvb98vl8Pp/P5/P5fD6fz+fz+Xw+n8/n8/l8Pp/P5/P5fD6fz+fz+Xw+n8/nP/YXAAAA///s3NEJACAUAkDaf6lGawahBxm3wH3opyCfz+fz+Xw+n8/n8/l8Pp/P5/P5fD4/9Kf/tdr99n75fD6fz+fz+Xw+n8/n8/l8Pp/P5//nT+8j7X6W/9pp/nw+n8/n8/l8Pp/P5/P5fD6fz+fz+Xw+n3/Ln95P2/32fvl8Pp/P5/P5fD6fz+fz+Xw+n8/n8/l8Pp/P5/P5fD6fz+fz+Xw+/xH/AAAA///t3EEJAAAMAzH/rqegz1EKOQGRcHw+n8/n8/l8Pp/P5/P5fD6fz+fz+Xw+n8/n8/l8Pp/P51f873/pui9JoQP0Fl++:2CDD     
   ^FT22,344^AFN,26,13^FH\^FDTanım :^FS
   ^FT22,76^AFN,26,13^FH\^FDDifuzyon :^FS
   ^FT145,380^FB500,3,10,^AUN,36,20^FH\^FD${data.productDescription}^FS
   ^FT22,175^AUN,26,13^FH\^FD${data.vehicleSequenceNumber}^FS
  ^FT450,175^AUN,26,13^FH\^FDSasi: ^FS
   ^FT560,175^AUN,26,13^FH\^FD${data.cha_num}^FS
   ^FT22,456^AFN,26,13^FH\^FDÜrün Kodu :^FS
   ^FT22,531^AFN,26,13^FH\^FDFirma Kodu :^FS
   ^FT404,531^AFN,26,13^FH\^FDFirma Adı :^FS
   ^FT572,531^AFN,26,13^FH\^FDA-PLAS^FS
   ^FT216,531^AFN,26,13^FH\^FD2000806^FS
   ^FT195,76^AFN,26,13^FH\^FD${data.productionDate}^FS
   ^FT520,664^AFN,52,26^FH\^FDKASA^FS
   ^FT482,717^AFN,52,26^FH\^FDETIKETI^FS
   ^FT195,456^AFN,26,13^FH\^FD${data.stockNumber}^FS
   ^FO130,570^BQN,2,6^FH\\^FDMM,A${data.workOrderNumber}^FS
   ^FT139,775^AFN,26,13^FH\^FD${data.workOrderNumber}^FS
   ^PQ1,0,1,Y^XZ`;

    // Yeni yazıcıya gönder
    printToNewPrinter(template);

    res.json({
      data: {
        barcode: BARKOD,
        works: ISEMRI,
        printFile: template,
      },
      error: false,
    });

    setTimeout(() => {
      tamponUretimDurumuGuncelleme(
        `${ISEMRI} işemri için PRINT alındıktan sonra tetiklendi.`
      );
    }, 1000);
  } catch (err) {
    res.status(400).json(err.message || err);
    console.error(err.message || err);
  }
});


async function printVersiyonEtiket(template) {
  let isSuccess = await client.write(template);

  if (!isSuccess) {
    setTimeout(() => {
      printVersiyonEtiket(template);
    }, 1000 * 5);
  }
}


// Yeni yazıcıya veri gönderme fonksiyonu
async function printToNewPrinter(template) {
  if (newPrinterConnected === 2) {
    newPrinterClient.write(template, function () {
      console.log("Template sent to new printer");
    });
  } else {
    console.log("New printer is not connected");
  }
}
module.exports = router;
