const async = require("async");
const cron = require("node-cron");
const logger = require("simple-node-logger");
const path = require("path");
const moment = require("moment");

const { getJitTemp,deleteTempJit,getLastJit, saveToJIT } = require("../services/works");

const currentFileName = path.basename(__filename, ".js");

const log = logger.createSimpleLogger({
  logFilePath: "./logs/" + currentFileName + ".log",
  timestampFormat: "DD.MM.YYYY HH:mm:ss.SSS",
});

module.exports = () => {
    let isWorking = 0;
  
    cron.schedule("* * * * *", async () => {

        if (isWorking) {
            return "işlem devam ettiği için yeni işlem başlatılmadı!";
          } else {
            isWorking = 1;
          }
      
          log.info("******** START ********");

          try {
            log.info(`JIT Tampon Temp  veriler alınıyor...`);
            const items = await getJitTemp().catch((err) => {
              log.info(
                `JIT Tampon Temp  veriler alınırken hata ile karşılaşıldı!`
              );
              throw err;
            });
            if(items.length == 0 )
              throw `Tampon Jit Create Yeterli Kayıt Mevcut Değil.`

            log.info(`JIT Tampon Temp   ${items.length} adet kayıt alındı.`);
            
            const sonArac = await getLastJit();

            let last_num_seq = Number(sonArac[0].vehicleSequenceNumber); // 19997 10020

            let tamponlar = [];

            console.log(items[items.length-1].num_seq ,last_num_seq );

            const bekleyen = (items[items.length-1].num_seq - last_num_seq) > 0 ? items[items.length-1].num_seq - last_num_seq : (items[items.length-1].num_seq - last_num_seq) + 9999; // 19999 Kontrolü 

            console.log(bekleyen)

            if(bekleyen > 50 )
              throw `!!!!!!!!! Bekleyen Sayısı Beklenenden fazla bir sıralama sorunu olabilir işlem durduruldu !!!!!!!!!`

            for (let i = 1; i <=  bekleyen ; i++) {
              last_num_seq = last_num_seq + 1;
        
              // araç sıra numaraları 10000-19998 arasında oluyor...
              if (last_num_seq == 19999) {
                last_num_seq = 10000;
              }
        
               let parca = items.find((a) => a.num_seq == last_num_seq) || {};
        
               tamponlar.push({
                id: parca.id || 0,
                dtg_id: parca.dtg_id || moment().format("YYMMDDHHmm"),
                num_seq: last_num_seq,
                cdsg:parca.cdsg || '00000000000E' , // patlayan yer if döngüsü bu kısında önce parca.cdsg insert özel renk var mı diye control varsa özel renk insert B.e
                MES2SUP_ID:parca.MES2SUP_ID || 0 ,
                DORA:parca.dora || moment().format("YYMMDDHHmm") ,
                uretim_ok:parca.uretim_ok || 0 ,
                qnt :parca.qnt || 1 ,
                PUNT :parca.PUNT || 'D' ,
                tip_rfr:parca.tip_rfr || 0 ,
                tip:parca.tip || 'TAMPON'
              });

              //console.log(`Araç Sıra No ${last_num_seq}`)
            }

            await async.mapSeries(tamponlar, async (tampon) => {
              console.log(`Araç Sıra No ${tampon.num_seq} coda_linea oluşturuluyor.`)

              if(tampon.id == 0)
              {
                console.log(`Özel Seri Araç`)

                await saveToJIT(tampon.dtg_id,tampon.num_seq,'0',tampon.cdsg,'','','','',tampon.MES2SUP_ID,tampon.DORA).catch((err) => {
                  log.info(
                    `ID=${tampon.id} için Connector oluşturulurken hata ile karşılaşıldı!`
                  );
                  throw err;
                });
                await deleteTempJit(tampon.id);

              } else {

                //console.log(tampon)

                await saveToJIT(tampon.dtg_id,tampon.num_seq,'0',tampon.cdsg,'','','','',tampon.MES2SUP_ID,tampon.DORA).catch((err) => {
                  log.info(
                    `ID=${tampon.id} için Connector oluşturulurken hata ile karşılaşıldı!`
                  );
                  throw err;
                });
                await deleteTempJit(tampon.id);

                //console.log(`Araç Sıra No ${last_num_seq}`)

              }
             
            });



            // await async
            // .mapSeries(items, async function (jitSiparis) {
            //   log.info(`ID=${jitSiparis.id} için Tampon  oluşturuluyor...`);

            //    console.log(jitSiparis)

            // });
    


        } catch (err) {

         log.error(err)

          }
      
          log.info("******** END ********");
          isWorking = 0;
        });
}