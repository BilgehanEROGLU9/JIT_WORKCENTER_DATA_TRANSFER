const db = require("../models");
const moment = require("moment");
const async = require("async");
const axios = require('axios'); // bilgehan canias
const fxp = require('fast-xml-parser'); // bilgehan canias
const musteriNo = require("./musteriNo"); // bilgehan canias
const { loadSession, saveSession, clearSession } = require('./auth'); // bilgehan jit canias


// bilgehan canias başlangıç
const parserOptions = {
    ignoreAttributes: false,
    ignoreNameSpace: true,
    parseAttributeValue: false,
    trimValues: true
};
// bilgehan canias bitiş

// bilgehan jit canias başlangıç
const baseUrl = 'http://IP_ADDRESS:8080/CaniasWS-v2/services/CaniasWebService';
const soapUrl = baseUrl + '?wsdl';
const jitUrl = 'http://IP_ADDRESS:3001/getJitDetails';

const soapHeaders = {
    'Content-Type': 'text/xml',
    'SOAPAction': '""'
};

function pickText(v) {
    if (v == null) return null;
    if (Array.isArray(v)) v = v[0];
    if (typeof v === 'object' && v['#text'] !== undefined) {
      return v['#text'];
    }
    return v;
  }
  

function htmlDecode(s) {
    return String(s)
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&');
}

function soapFaultText(xml) {
    // basit: faultstring’i yakalamaya çalış
    const m = String(xml || '').match(/<faultstring>([^<]+)<\/faultstring>/i);
    return m ? m[1] : '';
}

function isSessionInvalidFault(xml) {
    const t = (soapFaultText(xml) || String(xml || '')).toLowerCase();
    // Burayı Canias'ın gerçek mesajlarına göre genişletebilirsin
    return (
        t.includes('invalid session') ||
        (t.includes('session') && t.includes('invalid')) ||
        t.includes('not logged') ||
        (t.includes('failed to call service:') && t.includes('session closed'))
    );
}

async function caniasLoginAndPersist() {
    const loginEnvelope =
      '<Envelope xmlns="http://schemas.xmlsoap.org/soap/envelope/">' +
        '<Body>' +
          '<login xmlns="http://webservice.ias.com">' +
            '<Client>00</Client>' +
            '<Language>T</Language>' +
            '<DBServer>CANIAS</DBServer>' +
            '<DBName>IASLIVE</DBName>' +
            '<ApplicationServer>IP_ADDRESS:27499</ApplicationServer>' +
            '<Username>WEBSERVICE</Username>' +
            '<Password>Agt.2025</Password>' +
            '<Encrypted>false</Encrypted>' +
            '<Compression>false</Compression>' +
            '<LCheck></LCheck>' +
            '<VKey></VKey>' +
          '</login>' +
        '</Body>' +
      '</Envelope>';
  
    const res = await axios.post(soapUrl, loginEnvelope, {
      headers: soapHeaders,
      timeout: 60000
    });
  
    const parsed = fxp.parse(res.data, parserOptions);
    const body = parsed && parsed.Envelope && parsed.Envelope.Body;
    if (!body) {
      throw new Error('SOAP gövdesi bulunamadı (login)');
    }
  
    let multiRef = body.multiRef;
    if (multiRef && !Array.isArray(multiRef)) {
      multiRef = [multiRef];
    }
  
    const refNode = multiRef && multiRef.length ? multiRef[0] : null;
    if (!refNode) {
      throw new Error('multiRef bulunamadı (login)');
    }
  
    // 🔴 ÖNEMLİ KISIM: #text düzgün çekiliyor
    const sessionId = String(pickText(refNode.SessionId) || '');
    const securityKey = String(pickText(refNode.SecurityKey) || '');
  
    if (!sessionId || !securityKey) {
      throw new Error('SessionId / SecurityKey okunamadı (login)');
    }
  
    if (
      sessionId.includes('[object Object]') ||
      securityKey.includes('[object Object]')
    ) {
      throw new Error('SessionId / SecurityKey parse edilemedi (object olarak kaldı)');
    }
  
    const session = {
      sessionId,
      securityKey,
      createdAt: new Date().toISOString()
    };
  
    saveSession(session);
    return session;
  }
  

async function ensureSession() {
    const s = loadSession();
    if (s && s.sessionId && s.securityKey) return s;
    return await caniasLoginAndPersist();
}

async function callCreatePrdOrder(session, stockCode) {
    const callEnvelope = `
<Envelope xmlns="http://schemas.xmlsoap.org/soap/envelope/">
  <Body>
    <callService xmlns="http://webservice.ias.com">
      <SessionId>${session.sessionId}</SessionId>
      <SecurityKey>${session.securityKey}</SecurityKey>
      <ServiceId>CreatePrdOrder</ServiceId>
      <Parameters><![CDATA[
        <PARAMETERS>
          <PARAM>01</PARAM>
          <PARAM>02</PARAM>
          <PARAM>10</PARAM>
          <PARAM>${stockCode}</PARAM>
          <PARAM>1</PARAM>
        </PARAMETERS>
      ]]></Parameters>
      <Compressed>false</Compressed>
      <Permanent>false</Permanent>
      <ExtraVariables></ExtraVariables>
      <RequestId>0</RequestId>
    </callService>
  </Body>
</Envelope>`.trim();

    const res = await axios.post(soapUrl, callEnvelope, {
        headers: soapHeaders,
        timeout: 60000
    });

    return res.data; // SOAP XML
}

function extractWorkOrderNoFromSoap(callServiceXml) {
    const callParsed = fxp.parse(callServiceXml, parserOptions);
    const callBody = callParsed && callParsed.Envelope && callParsed.Envelope.Body;
    if (!callBody) throw new Error('SOAP gövdesi bulunamadı (callService response)');

    let callMultiRef = callBody.multiRef;
    if (callMultiRef && !Array.isArray(callMultiRef)) callMultiRef = [callMultiRef];
    if (!callMultiRef || !callMultiRef.length) throw new Error('multiRef bulunamadı (callService response)');

    // AGTRESULTTABLE içeren Value'yu bul
    let agtXml = null;
    for (const mr of callMultiRef) {
        const rawValue = pickText(mr.Value);
        if (!rawValue) continue;

        const decoded = htmlDecode(rawValue);
        if (decoded.indexOf('AGTRESULTTABLE') !== -1) {
            agtXml = decoded;
            break;
        }
    }

    if (!agtXml) {
        const err = new Error('AGTRESULTTABLE içeren Value bulunamadı (callService response)');
        err.code = 'NO_AGTRESULTTABLE';
        throw err;
      }
      

    const innerParsed = fxp.parse(agtXml, parserOptions);
    let row = innerParsed && innerParsed.AGTRESULTTABLE && innerParsed.AGTRESULTTABLE.ROW;
    if (Array.isArray(row)) row = row[0];

    let msgTxt = row && row.MSGTXT;
    msgTxt = pickText(msgTxt);

    if (!msgTxt || typeof msgTxt !== 'string') {
        throw new Error('MSGTXT alanı bulunamadı (AGTRESULTTABLE)');
    }

    const idx = msgTxt.indexOf('10-');
    if (idx === -1) {
        throw new Error('İş emri parse edilemedi, MSGTXT içinde "10-" yok. Gelen MSGTXT: ' + msgTxt);
    }

    let workOrderNo = msgTxt.substr(idx + 3, 13);
    workOrderNo = String(workOrderNo).trim();
    return workOrderNo;
}

async function getJitDetails(workOrderNo, stockCode) {
    const res = await axios.post(
        jitUrl,
        { ISEMRI: workOrderNo, STOKNO: stockCode },
        { headers: { 'Content-Type': 'application/json' }, timeout: 60000 }
    );
    return res.data;
}


async function createWorks_canias(stockCode) {
    let session = await ensureSession();
  
    // tek seferlik retry kontrolü
    let didRetry = false;
  
    while (true) {
      try {
        const soapXml = await callCreatePrdOrder(session, stockCode);
        const workOrderNo = extractWorkOrderNoFromSoap(soapXml);
        return await getJitDetails(workOrderNo, stockCode);
  
      } catch (e) {
        const faultXml = e && e.response && e.response.data;
  
        // 1) Session invalid fault ise zaten relogin
        const shouldReloginBecauseFault =
          faultXml && isSessionInvalidFault(faultXml);
  
        // 2) AGTRESULTTABLE yoksa da relogin deneyelim
        const shouldReloginBecauseNoAgt =
          e && e.code === 'NO_AGTRESULTTABLE';
  
        // sadece 1 kez relogin dene
        if (!didRetry && (shouldReloginBecauseFault || shouldReloginBecauseNoAgt)) {
          didRetry = true;
  
          // mümkünse logout dene (başarısız olsa da devam)
          try {
            if (session && session.sessionId) {
              await caniasLogout(session.sessionId);
            }
          } catch (_) {}
  
          // session’ı temizle + yeniden login
          clearSession();
          session = await caniasLoginAndPersist();
  
          // tekrar dene
          continue;
        }
  
        // relogin'e girmiyorsak veya retry hakkı bittiyse hatayı fırlat
        throw e;
      }
    }
  }
  

async function caniasLogout(sessionId) {
    const logoutEnvelope =
        '<Envelope xmlns="http://schemas.xmlsoap.org/soap/envelope/">' +
        '<Body>' +
        '<logout xmlns="http://webservice.ias.com">' +
        '<SessionId>' + sessionId + '</SessionId>' +
        '</logout>' +
        '</Body>' +
        '</Envelope>';

    const logoutRes = await axios.post(soapUrl, logoutEnvelope, {
        headers: soapHeaders,
        timeout: 60000
    });

    const logoutParsed = fxp.parse(logoutRes.data, parserOptions);
    const logoutBody = logoutParsed && logoutParsed.Envelope && logoutParsed.Envelope.Body;
    if (!logoutBody) return false;

    const logoutResponse = logoutBody.logoutResponse;
    let logoutReturn = logoutResponse && logoutResponse.logoutReturn;

    // objeyse #text içinden çek
    if (logoutReturn && typeof logoutReturn === 'object' && logoutReturn['#text'] !== undefined) {
        logoutReturn = logoutReturn['#text'];
    }

    return logoutReturn === true || logoutReturn === 'true' || logoutReturn === '1';
}

// bilgehan jit canias bitiş

module.exports = {
    getKaynakWorks: async (model, color) => {
        console.log(`getKaynakWorks service function is called.`);

        const operCode = "B-009"; // QP operasyon kodu

        const temp = await db.eesDB
            .query(
                "SELECT 	dbo.ISE_OPER.ISEMRI_NO, 	dbo.STK_MAS.MLZ_ADI, 	dbo.STK_MAS.MLZ_ADI_2 FROM 	dbo.ISE_OPER INNER JOIN dbo.STK_MAS ON dbo.STK_MAS.KAYITNO = dbo.ISE_OPER.STK_MAS_KAY WHERE 	dbo.ISE_OPER.KAPA_KODU = '' AND dbo.ISE_OPER.ISL_YERI = '202' AND dbo.ISE_OPER.ISE_BAKIYE > 0 AND OPER_KODU = :opercode AND MLZ_ADI_2 like :search ORDER BY 	MLZ_ADI", {
                replacements: {
                    opercode: operCode,
                    search: model + color + "%",
                },
                type: db.Sequelize.QueryTypes.SELECT,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    // bilgehan canias başlangıç
    getKaynakWorks_canias: async (model, color) => {
        console.log(`getKaynakWorks service function is called.`);

        const workCenter = "MNT-APT-027"; // QP kaynak makinesi kodu

        const temp = await db.caniasDB
            .query(
                `
                SELECT  TOP(1) OP.CONFIRMATION AS ISEMRI_NO, O.STEXT AS MLZ_ADI,  MC.BOMCODE AS MLZ_ADI_2
                    FROM IASPRDORDER O 
                        LEFT JOIN IASPRDOPR OP ON O.CLIENT = OP.CLIENT 
                        AND O.COMPANY = OP.COMPANY 
                        AND O.PLANT = OP.PLANT 
                        AND O.POTYPE = OP.POTYPE 
                        AND O.PRDORDER = OP.PRDORDER 
                        LEFT JOIN AGTMATCLASS MC ON MC.CLIENT = O.CLIENT 
                        AND MC.COMPANY = O.COMPANY 
                        AND MC.MATERIAL = O.MATERIAL 
                        LEFT JOIN IASWORKCENT WC ON WC.CLIENT = OP.CLIENT 
                        AND WC.COMPANY = OP.COMPANY 
                        AND WC.PLANT = OP.PLANT 
                        AND WC.WORKCENTER = OP.WORKCENTER 
                        LEFT JOIN IASMATCUSTOMERS C ON C.CLIENT = O.CLIENT 
                        AND C.COMPANY = O.COMPANY 
                        AND C.MATERIAL = O.MATERIAL 
                        AND C.VOPTIONS = O.VOPTIONS 
                        AND C.CUSTOMER = O.CUSTOMER 
                        AND C.VALIDFROM <= CAST(GETDATE() AS DATE) 
                        AND C.VALIDUNTIL >= CAST(GETDATE() AS DATE)
                        LEFT JOIN IASBOMITEM IT ON IT.MATERIAL = O.MATERIAL
                    WHERE O.CLIENT = '00' 
                        AND O.COMPANY = '01'
                        AND O.PLANT = '02'
                        AND WC.WORKCENTER LIKE :workCenter
                        AND O.ISDELETE = 0 
                        AND O.STATUS6 = 0 
                        AND O.STATUS2 = 1 
                        AND OP.STATUS3 = 0
                        AND (OP.TARGETOUT - OP.OUTPUT) >= QTYINBOX
                        AND MC.BOMCODE LIKE :search
                        AND (
                            -- BİLGEHAN İŞ EMRİ BAKİYE KONTROLÜ BAŞLANGIÇ - 16/12/2025
                            ISNULL(
                              (
                                SELECT 
                                  TARGETOUT 
                                FROM 
                                  IASPRDOPR 
                                WHERE 
                                  CONFIRMATION = OP.CONFIRMATION
                              ), 
                              0
                            ) - ISNULL(
                              (
                                SELECT 
                                  SUM(OUTPUT) 
                                FROM 
                                  AGTPRDCONFPARAM 
                                WHERE 
                                  CONFIRMATION = OP.CONFIRMATION
                              ), 
                              0
                            ) - 1
                          ) >= 0 -- BİLGEHAN İŞ EMRİ BAKİYE KONTROLÜ BİTİŞ - 16/12/2025
                    ORDER BY O.PRDORDER DESC;
                `
                , {
                    replacements: {
                        workCenter: workCenter,
                        search: model + color + "%",
                    },
                    type: db.Sequelize.QueryTypes.SELECT,
                }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    // bilgehan canias bitiş
    getWorksByStation: async (station) => {
        console.log(`getWorksByStation service function is called.`, station);

        let result = await db.eesDB.query(
            "SELECT 0 AS uSAYAC, io.ISE_UREMIK, sm.MLZ_ADI, sm.MLZ_ADI_2, io.ISE_BAKIYE, io.ISEMRI_NO AS RECEIPTNO, io.ISE_TARIH AS TRANSDATE, sm.DOSYA_YERI, sm.FOTO_NO AS FOTO_NO, sm.STOKNO AS STOCKNO, sm.TEK_RESNO, io.OPER_KODU ASPPROCESSNO, io.OPER_SIRA AS PPROCESSORDERNO, tm.SICIL AS PWORKSTATIONNO, io.ISE_MIKTAR AS QUANTITY, sm.DEPO AS DEPOTNO, io.TEZ_SURE AS DURATION, io.URE_BAS_TAR AS STARTDATE, io.URE_BITIS_TAR AS ENDDATE, '' AS GIDECEK_YERI, ISNULL( isemriMta.MTA_ADI, ISNULL( stokMta.MTA_ADI, ISNULL( ( SELECT TOP 1 MLZ_ADI FROM STK_MAS WHERE STOKNO = sm.MTA_STKNO ), '' ) ) ) AS MTA_ADI, ISNULL( isemriMta.MTA_MIKTAR, ISNULL( stokMta.MTA_MIKTAR, ISNULL(sm.MTA_MIKTAR, 0) ) ) AS MTA_MIKTAR, '' AS ANA_MAMUL_NO, sm.MLZ_ADI AS ANA_MAMUL_ADI, io.CARPAN, io.BOLEN, km.BKM_1SAY, km.VUR_1SAY, (SELECT TOP 1 OZELLIK_DETAY_KODU FROM STK_OZELLIK WHERE OZELLIK_KODU = 'PRINT_TAG' AND STK_MAS_KAY = io.STK_MAS_KAY) as PRINT_TAG FROM ISE_OPER AS io WITH (NOLOCK) LEFT JOIN STK_MAS AS sm WITH (NOLOCK) ON io.STK_MAS_KAY = sm.KAYITNO LEFT JOIN KAL_MAS AS km WITH (NOLOCK) ON io.KAL_MAS_KAY = km.KAYITNO LEFT JOIN TEZ_MAS AS tm WITH (NOLOCK) ON io.TEZ_MAS_KAY = tm.KAYITNO OUTER APPLY ( SELECT TOP 1 a.MLZ_MIKTAR AS MTA_MIKTAR, b.MLZ_ADI AS MTA_ADI FROM MLZ_MTA AS a LEFT JOIN STK_MAS AS b ON b.STOKNO = a.MTA_STKNO WHERE a.TESL_YERI = io.DOSYA_YERI AND a.MLZ_STKNO = sm.STOKNO ) AS isemriMta OUTER APPLY ( SELECT TOP 1 a.MLZ_MIKTAR AS MTA_MIKTAR, b.MLZ_ADI AS MTA_ADI FROM MLZ_MTA AS a LEFT JOIN STK_MAS AS b ON b.STOKNO = a.MTA_STKNO WHERE a.MLZ_STKNO = sm.STOKNO ) AS stokMta WHERE io.ISE_BAKIYE > 0 AND io.KAPA_KODU = '' AND io.URE_BAS_TAR <= GETDATE() AND tm.SICIL = :TEZGAH ORDER BY io.KAYITNO DESC",
            {
                type: db.Sequelize.QueryTypes.SELECT,
                replacements: {
                    TEZGAH: station,
                },
            }
        );

        return result;

    },
    // bilgehan canias başlangıç
    getWorksByStation_canias: async (station) => {
        console.log(`getWorksByStation_canias service function is called.`, station);

        let result = await db.caniasDB.query(
            `SELECT 0 AS uSAYAC, O.MATERIAL AS STOCKNO, BSC.DRAWNUM AS TEK_RESNO, MC.BOMCODE AS MLZ_ADI_2, '' AS DOSYA_YERI, MC.FOTONO AS FOTO_NO, MC.PRINTTAG AS PRINT_TAG, O.STEXT AS MLZ_ADI, OP.CONFIRMATION AS RECEIPTNO, OP.STDTEXTKEY AS ASPPROCESSNO, '001' AS PPROCESSORDERNO
        , CAST(OP.TARGETOUT AS FLOAT) AS QUANTITY, OP.OUTPUT AS ISE_UREMIK, CAST((OP.TARGETOUT - OP.OUTPUT) AS FLOAT) AS ISE_BAKIYE, OP.WORKCENTER AS PWORKSTATIONNO, O.OPENDATE AS TRANSDATE, O.PLANSTART AS STARTDATE, O.PLANEND AS ENDDATE, '' AS GIDECEK_YERI, O.WAREHOUSE AS DEPOTNO, MC.BOXNAME AS MTA_ADI, (OP.MACHINE / OP.TARGETOUT) AS DURATION,(
                        SELECT COUNT(*)
                        FROM IASPRDRST ST 
                            LEFT JOIN IASWCMACHSLOT SL ON SL.CLIENT = ST.CLIENT 
                            AND SL.COMPANY = ST.COMPANY 
                            AND SL.PLANT = ST.PLANT 
                            AND SL.WORKCENTER = ST.TOOLNUM 
                            AND SL.VALIDFROM <= CAST(GETDATE() AS DATE) 
                            AND SL.VALIDUNTIL >= CAST(GETDATE() AS DATE)
                        WHERE ST.CLIENT = OP.CLIENT 
                            AND ST.COMPANY = OP.COMPANY 
                            AND ST.PLANT = OP.PLANT 
                            AND ST.CONFIRMATION = OP.CONFIRMATION
                            AND SL.STATUS = 1) AS CARPAN, 0 AS BOLEN, NULL AS BKM_1SAY, NULL AS VUR_1SAY
                ,ISNULL((
            SELECT MAX(CAST(INBOXQTY AS FLOAT)) 
            FROM AGTBOXCONFITEM 
            WHERE CLIENT = O.CLIENT 
            AND COMPANY = O.COMPANY 
            AND PLANT = O.PLANT 
            AND BOXMATERIAL = O.MATERIAL 
            AND (CUSTOMER = O.CUSTOMER OR CUSTOMER = '*')
        ), 10) AS MTA_MIKTAR, '' AS ANA_MAMUL_NO, O.STEXT AS ANA_MAMUL_ADI

                FROM IASPRDORDER O 
                    LEFT JOIN IASPRDOPR OP ON O.CLIENT = OP.CLIENT 
                    AND O.COMPANY = OP.COMPANY 
                    AND O.PLANT = OP.PLANT 
                    AND O.POTYPE = OP.POTYPE 
                    AND O.PRDORDER = OP.PRDORDER 
                    LEFT JOIN AGTMATCLASS MC ON MC.CLIENT = O.CLIENT 
                    AND MC.COMPANY = O.COMPANY 
                    AND MC.MATERIAL = O.MATERIAL 
                    LEFT JOIN IASWORKCENT WC ON WC.CLIENT = OP.CLIENT 
                    AND WC.COMPANY = OP.COMPANY 
                    AND WC.PLANT = OP.PLANT 
                    AND WC.WORKCENTER = OP.WORKCENTER 
                    LEFT JOIN IASMATCUSTOMERS C ON C.CLIENT = O.CLIENT 
                    AND C.COMPANY = O.COMPANY 
                    AND C.MATERIAL = O.MATERIAL 
                    AND C.VOPTIONS = O.VOPTIONS 
                    AND C.CUSTOMER = O.CUSTOMER 
                    AND C.VALIDFROM <= CAST(GETDATE() AS DATE) 
                    AND C.VALIDUNTIL >= CAST(GETDATE() AS DATE)
                    LEFT JOIN IASMATBASIC AS BSC ON BSC.MATERIAL = O.MATERIAL
                WHERE O.CLIENT = '00' 
                    AND O.COMPANY = '01'
                    AND O.PLANT = '02'
                    AND WC.WORKCENTER LIKE :TEZGAH
                    AND O.ISDELETE = 0 
                    AND O.STATUS6 = 0 
                    AND O.STATUS2 = 1 
                    AND OP.STATUS3 = 0
                    AND (OP.TARGETOUT - OP.OUTPUT) >= QTYINBOX
                ORDER BY O.COMPANY, O.PLANT, O.POTYPE, O.PRDORDER, OP.OPERATION;`,
            {
                type: db.Sequelize.QueryTypes.SELECT,
                replacements: {
                    TEZGAH: station,
                },
            }
        );

        return result;

    },
    // bilgehan canias bitiş
    getDelmeWorks: async (model, color) => {
        console.log(`getDelmeWorks service function is called.`);

        const operCode = "M-047"; // QP operasyon kodu

        const temp = await db.eesDB
            .query(
                "SELECT 	dbo.ISE_OPER.ISEMRI_NO, 	dbo.STK_MAS.MLZ_ADI,  dbo.STK_MAS.STOKNO, 	dbo.STK_MAS.MLZ_ADI_2 FROM 	dbo.ISE_OPER INNER JOIN dbo.STK_MAS ON dbo.STK_MAS.KAYITNO = dbo.ISE_OPER.STK_MAS_KAY WHERE 	dbo.ISE_OPER.KAPA_KODU = '' AND dbo.ISE_OPER.ISL_YERI = '203' AND dbo.ISE_OPER.ISE_BAKIYE > 0 AND OPER_KODU = :opercode AND MLZ_ADI_2 like :search ORDER BY 	MLZ_ADI", {
                replacements: {
                    opercode: operCode,
                    search: model + color + "%",
                },
                type: db.Sequelize.QueryTypes.SELECT,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    // bilgehan canias başlangıç
    getDelmeWorks_canias: async (model, color) => {
        console.log(`getDelmeWorks_canias service function is called.`);

        const workCenter = "MNT-APT-025"; // QP operasyon kodu

        const temp = await db.caniasDB
            .query(
                `
                            SELECT  TOP(1) OP.CONFIRMATION AS ISEMRI_NO, O.STEXT AS MLZ_ADI, BSC.DRAWNUM AS STOKNO,  MC.BOMCODE AS MLZ_ADI_2
                                FROM IASPRDORDER O 
                                    LEFT JOIN IASPRDOPR OP ON O.CLIENT = OP.CLIENT 
                                    AND O.COMPANY = OP.COMPANY 
                                    AND O.PLANT = OP.PLANT 
                                    AND O.POTYPE = OP.POTYPE 
                                    AND O.PRDORDER = OP.PRDORDER 
                                    LEFT JOIN AGTMATCLASS MC ON MC.CLIENT = O.CLIENT 
                                    AND MC.COMPANY = O.COMPANY 
                                    AND MC.MATERIAL = O.MATERIAL 
                                    LEFT JOIN IASWORKCENT WC ON WC.CLIENT = OP.CLIENT 
                                    AND WC.COMPANY = OP.COMPANY 
                                    AND WC.PLANT = OP.PLANT 
                                    AND WC.WORKCENTER = OP.WORKCENTER 
                                    LEFT JOIN IASMATCUSTOMERS C ON C.CLIENT = O.CLIENT 
                                    AND C.COMPANY = O.COMPANY 
                                    AND C.MATERIAL = O.MATERIAL 
                                    AND C.VOPTIONS = O.VOPTIONS 
                                    AND C.CUSTOMER = O.CUSTOMER 
                                    AND C.VALIDFROM <= CAST(GETDATE() AS DATE) 
                                    AND C.VALIDUNTIL >= CAST(GETDATE() AS DATE)
                                    LEFT JOIN IASBOMITEM IT ON IT.MATERIAL = O.MATERIAL
                                    LEFT JOIN IASMATBASIC BSC ON BSC.MATERIAL = O.MATERIAL
                                WHERE O.CLIENT = '00' 
                                    AND O.COMPANY = '01'
                                    AND O.PLANT = '02'
                                    AND WC.WORKCENTER LIKE :workCenter
                                    AND O.ISDELETE = 0 
                                    AND O.STATUS6 = 0 
                                    AND O.STATUS2 = 1 
                                    AND OP.STATUS3 = 0
                                    AND (OP.TARGETOUT - OP.OUTPUT) >= QTYINBOX
                                    AND MC.BOMCODE LIKE :search
                                    AND (
                                        -- BİLGEHAN İŞ EMRİ BAKİYE KONTROLÜ BAŞLANGIÇ - 16/12/2025
                                        ISNULL(
                                          (
                                            SELECT 
                                              TARGETOUT 
                                            FROM 
                                              IASPRDOPR 
                                            WHERE 
                                              CONFIRMATION = OP.CONFIRMATION
                                          ), 
                                          0
                                        ) - ISNULL(
                                          (
                                            SELECT 
                                              SUM(OUTPUT) 
                                            FROM 
                                              AGTPRDCONFPARAM 
                                            WHERE 
                                              CONFIRMATION = OP.CONFIRMATION
                                          ), 
                                          0
                                        ) - 1
                                      ) >= 0 -- BİLGEHAN İŞ EMRİ BAKİYE KONTROLÜ BİTİŞ - 16/12/2025
                                ORDER BY O.PRDORDER DESC;
                            `
                , {// ORDER BY O.COMPANY, O.PLANT, O.POTYPE, O.PRDORDER, OP.OPERATION;
                    replacements: {
                        workCenter: workCenter,
                        search: model + color + "%",
                    },
                    type: db.Sequelize.QueryTypes.SELECT,
                }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    // bilgehan canias bitiş
    createWorks: async (stockCode) => {
        console.log(`createWorks service function is called.`);

        result = await db.eesDB.query(
            "exec sp_ISEMRI_YARAT_t @xSTOKNO = :stockCode, @xMIKTAR = '1' ,@xDERECE = '',@xDIFIZYON = '' ,@xARAC_SIRANO = '' ,@xISE_TURU = '01'",
            {
                type: db.Sequelize.QueryTypes.SELECT,
                replacements: {
                    stockCode: stockCode
                }
            }
        );

        return result;
    },
    // bilgehan jit canias başlangıç
    createWorks_canias,
    ensureSession,
    caniasLoginAndPersist,
    extractWorkOrderNoFromSoap,
    caniasLogout,
    // bilgehan jit canias bitiş
    getStockINFO: async (stockCode) => {
        console.log(`getStockINFO service function is called.`);

        const temp = await db.eesDB
            .query(
                "SELECT MLZ_ADI_2,STK_MAS.STOKNO,MLZ_ADI,MUS_DEPO_YERI as TYPE FROM STK_MAS WHERE STOKNO = :search", {
                replacements: {
                    search: stockCode,
                },
                type: db.Sequelize.QueryTypes.SELECT,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    // bilgehan canias başlangıç
    getStockINFO_canias: async (stockCode) => {
        console.log(`getStockINFO_canias service function is called.`);

        const temp = await db.caniasDB
            .query(
                `SELECT MC.BOMCODE AS MLZ_ADI_2, BSC.DRAWNUM AS STOKNO, X.STEXT AS MLZ_ADI 
                    FROM AGTMATCLASS AS MC INNER JOIN IASMATX AS X ON MC.MATERIAL = X.MATERIAL INNER JOIN IASMATBASIC AS BSC ON MC.MATERIAL = BSC.MATERIAL
                    WHERE X.LANGU = 'T' AND X.PLANT = '02' AND X.TEXTTYPE = 'S' AND BSC.DRAWNUM LIKE :DRAWNUM`, {
                replacements: {
                    DRAWNUM: `%${stockCode}%`,
                },
                type: db.Sequelize.QueryTypes.SELECT,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    // bilgehan canias bitiş
    saveToMontaj: async (
        ARAC_SIRA_NO,
        ISEMRI_NO,
        DIFIZYON,
        URUN_KODU,
        TANIM,
        TAMPON,
        TAMPON_RENK,
        SENSOR,
        KULLANILAN_STOK,
        HAT_ST
    ) => {
        try {
            console.log(`saveToMontaj service function is called.`);

            const findStock = (kod, stocks) =>
                stocks.find((x) => x.KOD == kod) ?
                    stocks.find((x) => x.KOD == kod)["TEK_RESNO"].toString() :
                    "0";

            const findStockMiktar = (kod, stocks) =>
                stocks.find((x) => x.KOD == kod) ?
                    stocks.find((x) => x.KOD == kod)["KULLANIM MIKTARI"] :
                    "0";

            const temp = await db.hatDB
                .query(
                    "INSERT INTO HAT_JIT_TABLE (HAT_ST,ISEMRI,DIFIZYON,ARAC_SIRA_NO,URUN_KODU,TANIM,TARIH,TAMPON,TAMPON_RENK,TAMPON_KLIPS,ALT_IZGARA,UST_IZGARA,C_SHAPE_SOL,C_SHAPE_SAG,L_SHAPE_SOL,L_SHAPE_SAG,RADAR,AGS,AGS_KABLOSU,AGS_PLASTIK_KLIPS_SOL,AGS_PLASTIK_KLIPS_SAG,AGS_METAL_KLIPS,ALT_KORNIS,ALT_PARCA,BULL_BAR,SKID_PLATE,CODOLINO_SOL,VIDA1,VIDA2,VIDA3,SIS_FAR_SOL,SIS_FAR_SAG,CODOLINO_SAG,CEKI_TAPASI,PARK_SENSORU_BRAKET_A,PARK_SENSORU_BRAKET_B,PARK_SENSORU_BRAKET_C,PARK_SENSORU_BRAKET_D,PARK_SENSORU_A,PARK_SENSORU_B,PARK_SENSORU_C,PARK_SENSORU_D,LOGO,VIDA_1_SAYISI,VIDA_2_SAYISI,VIDA_3_SAYISI,SENSOR) VALUES (:HAT_ST,:ISEMRI_NO,:DIFIZYON,:ARAC_SIRA_NO,:URUN_KODU,:TANIM,:TARIH,:TAMPON,:TAMPON_RENK,:TAMPON_KLIPS,:ALT_IZGARA,:UST_IZGARA,:C_SHAPE_SOL,:C_SHAPE_SAG,:L_SHAPE_SOL,:L_SHAPE_SAG,:RADAR,:AGS,:AGS_KABLOSU,:AGS_PLASTIK_KLIPS_SOL,:AGS_PLASTIK_KLIPS_SAG,:AGS_METAL_KLIPS,:ALT_KORNIS,:ALT_PARCA,:BULL_BAR,:SKID_PLATE,:CODOLINO_SOL,:VIDA1,:VIDA2,:VIDA3,:SIS_FAR_SOL,:SIS_FAR_SAG,:CODOLINO_SAG,:CEKI_TAPASI,:PARK_SENSORU_BRAKET_A,:PARK_SENSORU_BRAKET_B,:PARK_SENSORU_BRAKET_C,:PARK_SENSORU_BRAKET_D,:PARK_SENSORU_A,:PARK_SENSORU_B,:PARK_SENSORU_C,:PARK_SENSORU_D,:LOGO,:VIDA_1_SAYISI,:VIDA_2_SAYISI,:VIDA_3_SAYISI,:SENSOR)", {
                    replacements: {
                        HAT_ST: HAT_ST,
                        ISEMRI_NO: ISEMRI_NO,
                        DIFIZYON: DIFIZYON,
                        ARAC_SIRA_NO: ARAC_SIRA_NO,
                        URUN_KODU: URUN_KODU,
                        TANIM: TANIM,
                        TARIH: moment(new Date()).format("YYYY-MM-DD HH:mm:ss.SSS"),
                        TAMPON: TAMPON.replace("CRS", "CROS"),
                        TAMPON_RENK: TAMPON_RENK,
                        CEKI_TAPASI: TAMPON_RENK,
                        TAMPON_KLIPS: findStock("D017", KULLANILAN_STOK),
                        ALT_IZGARA: findStock("D002", KULLANILAN_STOK),
                        UST_IZGARA: findStock("D003", KULLANILAN_STOK),
                        C_SHAPE_SOL: findStock("D007.1", KULLANILAN_STOK),
                        C_SHAPE_SAG: findStock("D007.2", KULLANILAN_STOK),
                        L_SHAPE_SOL: findStock("D008.1", KULLANILAN_STOK),
                        L_SHAPE_SAG: findStock("D008.2", KULLANILAN_STOK),
                        RADAR: findStock("D004", KULLANILAN_STOK),
                        AGS: findStock("D012", KULLANILAN_STOK),
                        AGS_KABLOSU: findStock("D013", KULLANILAN_STOK),
                        AGS_PLASTIK_KLIPS_SOL: findStock("D019.1", KULLANILAN_STOK),
                        AGS_PLASTIK_KLIPS_SAG: findStock("D019.2", KULLANILAN_STOK),
                        AGS_METAL_KLIPS: findStock("D018", KULLANILAN_STOK),
                        ALT_KORNIS: findStock("D006", KULLANILAN_STOK),
                        ALT_PARCA: findStock("D005", KULLANILAN_STOK),
                        BULL_BAR: findStock("D009", KULLANILAN_STOK),
                        SKID_PLATE: findStock("D010", KULLANILAN_STOK),
                        CODOLINO_SOL: findStock("D011.1", KULLANILAN_STOK),
                        VIDA1: findStock("D014", KULLANILAN_STOK).replace(/\//g, "-"),
                        VIDA2: findStock("D015", KULLANILAN_STOK).replace(/\//g, "-"),
                        VIDA3: findStock("D016", KULLANILAN_STOK).replace(/\//g, "-"),
                        SIS_FAR_SOL: findStock("D020", KULLANILAN_STOK),
                        SIS_FAR_SAG: findStock("D020", KULLANILAN_STOK),
                        CODOLINO_SAG: findStock("D011.2", KULLANILAN_STOK),
                        PARK_SENSORU_BRAKET_A: TAMPON_RENK,
                        PARK_SENSORU_BRAKET_B: TAMPON_RENK,
                        PARK_SENSORU_BRAKET_C: TAMPON_RENK,
                        PARK_SENSORU_BRAKET_D: TAMPON_RENK,
                        PARK_SENSORU_A: TAMPON_RENK,
                        PARK_SENSORU_B: TAMPON_RENK,
                        PARK_SENSORU_C: TAMPON_RENK,
                        PARK_SENSORU_D: TAMPON_RENK,
                        LOGO: "FIAT",
                        VIDA_1_SAYISI: findStockMiktar("D014", KULLANILAN_STOK),
                        VIDA_2_SAYISI: findStockMiktar("D015", KULLANILAN_STOK),
                        VIDA_3_SAYISI: findStockMiktar("D016", KULLANILAN_STOK),
                        SENSOR: SENSOR,
                    },
                    type: db.Sequelize.QueryTypes.INSERT,
                }
                )
                .catch((err) => {
                    throw err.message;
                });

            return temp;
        } catch (err) {
            throw err;
        }
    },
    // Bilgehan canias başlangıç
    saveToMontaj_canias: async (
        ARAC_SIRA_NO,
        ISEMRI_NO,
        DIFIZYON,
        URUN_KODU,
        TANIM,
        TAMPON,
        TAMPON_RENK,
        SENSOR,
        KULLANILAN_STOK,
        HAT_ST
    ) => {
        try {
            console.log(`saveToMontaj_canias service function is called.`);

            TANIM = TANIM.replace(/İ/g, 'I')
                .replace(/ı/g, 'i')
                .replace(/Ş/g, 'S')
                .replace(/ş/g, 's')
                .replace(/Ğ/g, 'G')
                .replace(/ğ/g, 'g')
                .replace(/Ü/g, 'U')
                .replace(/ü/g, 'u')
                .replace(/Ö/g, 'O')
                .replace(/ö/g, 'o')
                .replace(/Ç/g, 'C')
                .replace(/ç/g, 'c');

            // 1) Verilen KOD için tüm TEK_RESNO'ları array olarak döndür
            const findInCustomer = (kod) => {
                return musteriNo
                    .filter(function (x) { return x.KOD == kod; })      // ilgili KOD'a sahip tüm satırlar
                    .map(function (x) {
                        return x.TEK_RESNO != null ? x.TEK_RESNO.toString() : null;
                    })
                    .filter(function (x) { return x !== null; });       // null'ları ayıkla
            };

            // 2) Stoklarda, bu TEK_RESNO'lardan herhangi biri var mı diye bak
            const findInTree = (kod, stocks) => {
                const tekResNoList = findInCustomer(kod);  // örn: ["101", "102", "205"]

                // müşteri tablosunda bu KOD için hiç satır yoksa
                if (!tekResNoList.length) {
                    return {
                        TEK_RESNO: "0",
                        KULLANIM_MIKTARI: "0"
                    };
                }

                // stocks içinde, TEK_RESNO bu listede olan ilk kaydı bul
                const found = stocks.find(function (x) {
                    if (x.TEK_RESNO == null) return false;
                    var tekRes = x.TEK_RESNO.toString();
                    return tekResNoList.indexOf(tekRes) !== -1;
                });

                if (!found) {
                    return {
                        TEK_RESNO: "0",
                        KULLANIM_MIKTARI: "0"
                    };
                }

                var tekResStr = found.TEK_RESNO != null ? found.TEK_RESNO.toString() : "0";
                var miktarStr = found.KULLANIM_MIKTARI != null ? found.KULLANIM_MIKTARI.toString() : "0";

                return {
                    TEK_RESNO: tekResStr,
                    KULLANIM_MIKTARI: miktarStr
                };
            };



            const temp = await db.hatDB
                .query(
                    "INSERT INTO HAT_JIT_TABLE (HAT_ST,ISEMRI,DIFIZYON,ARAC_SIRA_NO,URUN_KODU,TANIM,TARIH,TAMPON,TAMPON_RENK,TAMPON_KLIPS,ALT_IZGARA,UST_IZGARA,C_SHAPE_SOL,C_SHAPE_SAG,L_SHAPE_SOL,L_SHAPE_SAG,RADAR,AGS,AGS_KABLOSU,AGS_PLASTIK_KLIPS_SOL,AGS_PLASTIK_KLIPS_SAG,AGS_METAL_KLIPS,ALT_KORNIS,ALT_PARCA,BULL_BAR,SKID_PLATE,CODOLINO_SOL,VIDA1,VIDA2,VIDA3,SIS_FAR_SOL,SIS_FAR_SAG,CODOLINO_SAG,CEKI_TAPASI,PARK_SENSORU_BRAKET_A,PARK_SENSORU_BRAKET_B,PARK_SENSORU_BRAKET_C,PARK_SENSORU_BRAKET_D,PARK_SENSORU_A,PARK_SENSORU_B,PARK_SENSORU_C,PARK_SENSORU_D,LOGO,VIDA_1_SAYISI,VIDA_2_SAYISI,VIDA_3_SAYISI,SENSOR) VALUES (:HAT_ST,:ISEMRI_NO,:DIFIZYON,:ARAC_SIRA_NO,:URUN_KODU,:TANIM,:TARIH,:TAMPON,:TAMPON_RENK,:TAMPON_KLIPS,:ALT_IZGARA,:UST_IZGARA,:C_SHAPE_SOL,:C_SHAPE_SAG,:L_SHAPE_SOL,:L_SHAPE_SAG,:RADAR,:AGS,:AGS_KABLOSU,:AGS_PLASTIK_KLIPS_SOL,:AGS_PLASTIK_KLIPS_SAG,:AGS_METAL_KLIPS,:ALT_KORNIS,:ALT_PARCA,:BULL_BAR,:SKID_PLATE,:CODOLINO_SOL,:VIDA1,:VIDA2,:VIDA3,:SIS_FAR_SOL,:SIS_FAR_SAG,:CODOLINO_SAG,:CEKI_TAPASI,:PARK_SENSORU_BRAKET_A,:PARK_SENSORU_BRAKET_B,:PARK_SENSORU_BRAKET_C,:PARK_SENSORU_BRAKET_D,:PARK_SENSORU_A,:PARK_SENSORU_B,:PARK_SENSORU_C,:PARK_SENSORU_D,:LOGO,:VIDA_1_SAYISI,:VIDA_2_SAYISI,:VIDA_3_SAYISI,:SENSOR)", {
                    replacements: {
                        HAT_ST: HAT_ST,
                        ISEMRI_NO: ISEMRI_NO,
                        DIFIZYON: DIFIZYON,
                        ARAC_SIRA_NO: ARAC_SIRA_NO,
                        URUN_KODU: URUN_KODU,
                        TANIM: TANIM,
                        TARIH: moment(new Date()).format("YYYY-MM-DD HH:mm:ss.SSS"),
                        TAMPON: TAMPON.replace("CRS", "CROS"),
                        TAMPON_RENK: TAMPON_RENK,
                        CEKI_TAPASI: TAMPON_RENK,
                        TAMPON_KLIPS: findInTree("D017", KULLANILAN_STOK).TEK_RESNO,
                        ALT_IZGARA: findInTree("D002", KULLANILAN_STOK).TEK_RESNO,
                        UST_IZGARA: findInTree("D003", KULLANILAN_STOK).TEK_RESNO,
                        C_SHAPE_SOL: findInTree("D007.1", KULLANILAN_STOK).TEK_RESNO,
                        C_SHAPE_SAG: findInTree("D007.2", KULLANILAN_STOK).TEK_RESNO,
                        L_SHAPE_SOL: findInTree("D008.1", KULLANILAN_STOK).TEK_RESNO,
                        L_SHAPE_SAG: findInTree("D008.2", KULLANILAN_STOK).TEK_RESNO,
                        RADAR: findInTree("D004", KULLANILAN_STOK).TEK_RESNO,
                        AGS: findInTree("D012", KULLANILAN_STOK).TEK_RESNO,
                        AGS_KABLOSU: findInTree("D013", KULLANILAN_STOK).TEK_RESNO,
                        AGS_PLASTIK_KLIPS_SOL: findInTree("D019.1", KULLANILAN_STOK).TEK_RESNO,
                        AGS_PLASTIK_KLIPS_SAG: findInTree("D019.2", KULLANILAN_STOK).TEK_RESNO,
                        AGS_METAL_KLIPS: findInTree("D018", KULLANILAN_STOK).TEK_RESNO,
                        ALT_KORNIS: findInTree("D006", KULLANILAN_STOK).TEK_RESNO,
                        ALT_PARCA: findInTree("D005", KULLANILAN_STOK).TEK_RESNO,
                        BULL_BAR: findInTree("D009", KULLANILAN_STOK).TEK_RESNO,
                        SKID_PLATE: findInTree("D010", KULLANILAN_STOK).TEK_RESNO,
                        CODOLINO_SOL: findInTree("D011.1", KULLANILAN_STOK).TEK_RESNO,
                        VIDA1: findInTree("D014", KULLANILAN_STOK).TEK_RESNO.replace(/\//g, "-"),
                        VIDA2: findInTree("D015", KULLANILAN_STOK).TEK_RESNO.replace(/\//g, "-"),
                        VIDA3: findInTree("D016", KULLANILAN_STOK).TEK_RESNO.replace(/\//g, "-"),
                        SIS_FAR_SOL: findInTree("D020", KULLANILAN_STOK).TEK_RESNO,
                        SIS_FAR_SAG: findInTree("D020", KULLANILAN_STOK).TEK_RESNO,
                        CODOLINO_SAG: findInTree("D011.2", KULLANILAN_STOK).TEK_RESNO,
                        PARK_SENSORU_BRAKET_A: TAMPON_RENK,
                        PARK_SENSORU_BRAKET_B: TAMPON_RENK,
                        PARK_SENSORU_BRAKET_C: TAMPON_RENK,
                        PARK_SENSORU_BRAKET_D: TAMPON_RENK,
                        PARK_SENSORU_A: TAMPON_RENK,
                        PARK_SENSORU_B: TAMPON_RENK,
                        PARK_SENSORU_C: TAMPON_RENK,
                        PARK_SENSORU_D: TAMPON_RENK,
                        LOGO: "FIAT",
                        VIDA_1_SAYISI: findInTree("D014", KULLANILAN_STOK).KULLANIM_MIKTARI,
                        VIDA_2_SAYISI: findInTree("D015", KULLANILAN_STOK).KULLANIM_MIKTARI,
                        VIDA_3_SAYISI: findInTree("D016", KULLANILAN_STOK).KULLANIM_MIKTARI,
                        SENSOR: SENSOR,
                    },
                    type: db.Sequelize.QueryTypes.INSERT,
                }
                )
                .catch((err) => {
                    throw err.message;
                });

            return temp;
        } catch (err) {
            throw err;
        }
    },
    // Bilgehan canias bitiş
    saveToMontajOzelRenk: async (
        ARAC_SIRA_NO,
        ISEMRI_NO,
        DIFIZYON,
        URUN_KODU,
        TANIM,
        HAT_ST
    ) => {
        try {
            console.log(`saveToMontaj  Özel Renk service function is called.`);


            const temp = await db.hatDB
                .query(
                    "INSERT INTO HAT_JIT_TABLE (HAT_ST,ISEMRI,DIFIZYON,ARAC_SIRA_NO,URUN_KODU,TANIM,TARIH,TAMPON,TAMPON_RENK,TAMPON_KLIPS,ALT_IZGARA,UST_IZGARA,C_SHAPE_SOL,C_SHAPE_SAG,L_SHAPE_SOL,L_SHAPE_SAG,RADAR,AGS,AGS_KABLOSU,AGS_PLASTIK_KLIPS_SOL,AGS_PLASTIK_KLIPS_SAG,AGS_METAL_KLIPS,ALT_KORNIS,ALT_PARCA,BULL_BAR,SKID_PLATE,CODOLINO_SOL,VIDA1,VIDA2,VIDA3,SIS_FAR_SOL,SIS_FAR_SAG,CODOLINO_SAG,CEKI_TAPASI,PARK_SENSORU_BRAKET_A,PARK_SENSORU_BRAKET_B,PARK_SENSORU_BRAKET_C,PARK_SENSORU_BRAKET_D,PARK_SENSORU_A,PARK_SENSORU_B,PARK_SENSORU_C,PARK_SENSORU_D,LOGO,VIDA_1_SAYISI,VIDA_2_SAYISI,VIDA_3_SAYISI,SENSOR) VALUES (:HAT_ST,:ISEMRI_NO,:DIFIZYON,:ARAC_SIRA_NO,:URUN_KODU,:TANIM,:TARIH,:TAMPON,:TAMPON_RENK,:TAMPON_KLIPS,:ALT_IZGARA,:UST_IZGARA,:C_SHAPE_SOL,:C_SHAPE_SAG,:L_SHAPE_SOL,:L_SHAPE_SAG,:RADAR,:AGS,:AGS_KABLOSU,:AGS_PLASTIK_KLIPS_SOL,:AGS_PLASTIK_KLIPS_SAG,:AGS_METAL_KLIPS,:ALT_KORNIS,:ALT_PARCA,:BULL_BAR,:SKID_PLATE,:CODOLINO_SOL,:VIDA1,:VIDA2,:VIDA3,:SIS_FAR_SOL,:SIS_FAR_SAG,:CODOLINO_SAG,:CEKI_TAPASI,:PARK_SENSORU_BRAKET_A,:PARK_SENSORU_BRAKET_B,:PARK_SENSORU_BRAKET_C,:PARK_SENSORU_BRAKET_D,:PARK_SENSORU_A,:PARK_SENSORU_B,:PARK_SENSORU_C,:PARK_SENSORU_D,:LOGO,:VIDA_1_SAYISI,:VIDA_2_SAYISI,:VIDA_3_SAYISI,:SENSOR)", {
                    replacements: {
                        HAT_ST: HAT_ST,
                        ISEMRI_NO: ISEMRI_NO,
                        DIFIZYON: DIFIZYON,
                        ARAC_SIRA_NO: ARAC_SIRA_NO,
                        URUN_KODU: URUN_KODU,
                        TANIM: TANIM,
                        TARIH: moment(new Date()).format("YYYY-MM-DD HH:mm:ss.SSS"),
                        TAMPON: 'XXX',
                        TAMPON_RENK: '888',
                        CEKI_TAPASI: '888',
                        TAMPON_KLIPS: '',
                        ALT_IZGARA: '',
                        UST_IZGARA: '',
                        C_SHAPE_SOL: '',
                        C_SHAPE_SAG: '',
                        L_SHAPE_SOL: '',
                        L_SHAPE_SAG: '',
                        RADAR: '',
                        AGS: '',
                        AGS_KABLOSU: '',
                        AGS_PLASTIK_KLIPS_SOL: '',
                        AGS_PLASTIK_KLIPS_SAG: '',
                        AGS_METAL_KLIPS: '',
                        ALT_KORNIS: '',
                        ALT_PARCA: '',
                        BULL_BAR: '',
                        SKID_PLATE: '',
                        CODOLINO_SOL: '',
                        VIDA1: '',
                        VIDA2: '',
                        VIDA3: '',
                        SIS_FAR_SOL: '',
                        SIS_FAR_SAG: '',
                        CODOLINO_SAG: '',
                        PARK_SENSORU_BRAKET_A: '888',
                        PARK_SENSORU_BRAKET_B: '888',
                        PARK_SENSORU_BRAKET_C: '888',
                        PARK_SENSORU_BRAKET_D: '888',
                        PARK_SENSORU_A: '888',
                        PARK_SENSORU_B: '888',
                        PARK_SENSORU_C: '888',
                        PARK_SENSORU_D: '888',
                        LOGO: "FIAT",
                        VIDA_1_SAYISI: 0,
                        VIDA_2_SAYISI: 0,
                        VIDA_3_SAYISI: 0,
                        SENSOR: '0',
                    },
                    type: db.Sequelize.QueryTypes.INSERT,
                }
                )
                .catch((err) => {
                    throw err.message;
                });

            return temp;
        } catch (err) {
            throw err;
        }
    },
    // bilgehan canias başlangıç
    saveToMontajOzelRenk_canias: async (
        ARAC_SIRA_NO,
        ISEMRI_NO,
        DIFIZYON,
        URUN_KODU,
        TANIM,
        HAT_ST
    ) => {
        try {
            console.log(`saveToMontaj_canias Özel Renk service function is called.`);


            /* const temp = await db.hatDB
                .query(
                    "INSERT INTO HAT_JIT_TABLE (HAT_ST,ISEMRI,DIFIZYON,ARAC_SIRA_NO,URUN_KODU,TANIM,TARIH,TAMPON,TAMPON_RENK,TAMPON_KLIPS,ALT_IZGARA,UST_IZGARA,C_SHAPE_SOL,C_SHAPE_SAG,L_SHAPE_SOL,L_SHAPE_SAG,RADAR,AGS,AGS_KABLOSU,AGS_PLASTIK_KLIPS_SOL,AGS_PLASTIK_KLIPS_SAG,AGS_METAL_KLIPS,ALT_KORNIS,ALT_PARCA,BULL_BAR,SKID_PLATE,CODOLINO_SOL,VIDA1,VIDA2,VIDA3,SIS_FAR_SOL,SIS_FAR_SAG,CODOLINO_SAG,CEKI_TAPASI,PARK_SENSORU_BRAKET_A,PARK_SENSORU_BRAKET_B,PARK_SENSORU_BRAKET_C,PARK_SENSORU_BRAKET_D,PARK_SENSORU_A,PARK_SENSORU_B,PARK_SENSORU_C,PARK_SENSORU_D,LOGO,VIDA_1_SAYISI,VIDA_2_SAYISI,VIDA_3_SAYISI,SENSOR) VALUES (:HAT_ST,:ISEMRI_NO,:DIFIZYON,:ARAC_SIRA_NO,:URUN_KODU,:TANIM,:TARIH,:TAMPON,:TAMPON_RENK,:TAMPON_KLIPS,:ALT_IZGARA,:UST_IZGARA,:C_SHAPE_SOL,:C_SHAPE_SAG,:L_SHAPE_SOL,:L_SHAPE_SAG,:RADAR,:AGS,:AGS_KABLOSU,:AGS_PLASTIK_KLIPS_SOL,:AGS_PLASTIK_KLIPS_SAG,:AGS_METAL_KLIPS,:ALT_KORNIS,:ALT_PARCA,:BULL_BAR,:SKID_PLATE,:CODOLINO_SOL,:VIDA1,:VIDA2,:VIDA3,:SIS_FAR_SOL,:SIS_FAR_SAG,:CODOLINO_SAG,:CEKI_TAPASI,:PARK_SENSORU_BRAKET_A,:PARK_SENSORU_BRAKET_B,:PARK_SENSORU_BRAKET_C,:PARK_SENSORU_BRAKET_D,:PARK_SENSORU_A,:PARK_SENSORU_B,:PARK_SENSORU_C,:PARK_SENSORU_D,:LOGO,:VIDA_1_SAYISI,:VIDA_2_SAYISI,:VIDA_3_SAYISI,:SENSOR)", {
                    replacements: {
                        HAT_ST: HAT_ST,
                        ISEMRI_NO: ISEMRI_NO,
                        DIFIZYON: DIFIZYON,
                        ARAC_SIRA_NO: ARAC_SIRA_NO,
                        URUN_KODU: URUN_KODU,
                        TANIM: TANIM,
                        TARIH: moment(new Date()).format("YYYY-MM-DD HH:mm:ss.SSS"),
                        TAMPON: 'XXX',
                        TAMPON_RENK: '888',
                        CEKI_TAPASI: '888',
                        TAMPON_KLIPS: '',
                        ALT_IZGARA: '',
                        UST_IZGARA: '',
                        C_SHAPE_SOL: '',
                        C_SHAPE_SAG: '',
                        L_SHAPE_SOL: '',
                        L_SHAPE_SAG: '',
                        RADAR: '',
                        AGS: '',
                        AGS_KABLOSU: '',
                        AGS_PLASTIK_KLIPS_SOL: '',
                        AGS_PLASTIK_KLIPS_SAG: '',
                        AGS_METAL_KLIPS: '',
                        ALT_KORNIS: '',
                        ALT_PARCA: '',
                        BULL_BAR: '',
                        SKID_PLATE: '',
                        CODOLINO_SOL: '',
                        VIDA1: '',
                        VIDA2: '',
                        VIDA3: '',
                        SIS_FAR_SOL: '',
                        SIS_FAR_SAG: '',
                        CODOLINO_SAG: '',
                        PARK_SENSORU_BRAKET_A: '888',
                        PARK_SENSORU_BRAKET_B: '888',
                        PARK_SENSORU_BRAKET_C: '888',
                        PARK_SENSORU_BRAKET_D: '888',
                        PARK_SENSORU_A: '888',
                        PARK_SENSORU_B: '888',
                        PARK_SENSORU_C: '888',
                        PARK_SENSORU_D: '888',
                        LOGO: "FIAT",
                        VIDA_1_SAYISI: 0,
                        VIDA_2_SAYISI: 0,
                        VIDA_3_SAYISI: 0,
                        SENSOR: '0',
                    },
                    type: db.Sequelize.QueryTypes.INSERT,
                }
                )
                .catch((err) => {
                    throw err.message;
                });

            return temp; */
        } catch (err) {
            throw err;
        }
    },
    // bilgehan canias bitiş
    saveToDelme: async (
        ARAC_SIRA_NO,
        ISEMRI_NO,
        DIFIZYON,
        URUN_KODU,
        TANIM,
        TARIH,
        TAMPON,
        TAMPON_RENK,
        BDM_ST = 0
    ) => {
        console.log(`saveToDelme service function is called.`);

        const temp = await db.delmeDB
            .query(
                "INSERT INTO BDM_JIT_TABLE (ISEMRI,DIFIZYON,ARAC_SIRA_NO,URUN_KODU,TANIM,TARIH,TAMPON,TAMPON_RENK,BDM_ST) VALUES (:ISEMRI_NO,:DIFIZYON,:ARAC_SIRA_NO,:URUN_KODU,:TANIM,:TARIH,:TAMPON,:TAMPON_RENK,:BDM_ST)", {
                replacements: {
                    ISEMRI_NO: ISEMRI_NO,
                    DIFIZYON: DIFIZYON,
                    ARAC_SIRA_NO: ARAC_SIRA_NO,
                    URUN_KODU: URUN_KODU,
                    TANIM: TANIM,
                    TARIH: moment(new Date()).format("YYYY-MM-DD HH:mm:ss.SSS") || TARIH,
                    TAMPON: TAMPON.replace("CRS", "CROS"),
                    TAMPON_RENK: TAMPON_RENK,
                    BDM_ST: BDM_ST,
                },
                type: db.Sequelize.QueryTypes.INSERT,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    getTamponST: async () => {
        console.log(`getTamponST service function is called.`);

        const temp = await db.hatDB
            .query(
                "select ID,ISEMRI,DIFIZYON,ARAC_SIRA_NO,URUN_KODU,HAT_ST from HAT_JIT_TABLE where FIRMA_KODU = 0 and HAT_ST in (2,3,4,70)", {
                type: db.Sequelize.QueryTypes.SELECT,
            }
            )
            .catch((err) => {
                throw err.message;
            });
        return temp;
    },
    setTamponST: async (ISEMRI, DIFIZYON, ARAC_SIRA_NO, URUN_KODU, ST) => {
        console.log(`setTamponST service function is called.`);

        return db.jitDB
            .query(
                "update coda_linea SET uretim_ok = :st where cdsg = :URUN_KODU and num_seq = :ARAC_SIRA_NO and dora = :DIFIZYON", {
                replacements: {
                    st: ST,
                    URUN_KODU: URUN_KODU,
                    ARAC_SIRA_NO: ARAC_SIRA_NO,
                    DIFIZYON: DIFIZYON,
                },
                type: db.Sequelize.QueryTypes.UPDATE,
            }
            )
            .catch((err) => {
                throw err.message;
            });
    },
    setBankoTransfer: (ID) => {
        console.log(`setBankoTransfer service function is called.`);

        return db.hatDB
            .query("update HAT_JIT_TABLE SET FIRMA_KODU = 1 where ID = :ID", {
                replacements: {
                    ID: ID,
                },
                type: db.Sequelize.QueryTypes.UPDATE,
            })
            .catch((err) => {
                throw err.message;
            });
    },
    setMontajIskartaST: async () => {
        console.log(`setMontajIskartaST service function is called.`);

        const temp = await db.hatDB
            .query(
                "UPDATE HAT_JIT_TABLE SET HAT_ST = 99 WHERE GETDATE() > DATEADD(MINUTE, 2, TARIH) and HAT_ST = 98", {
                type: db.Sequelize.QueryTypes.UPDATE,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    getDelme: async () => {
        console.log(`getDelme service function is called.`);

        const temp = await db.hatDB
            .query(
                "select * from HAT_JIT_TABLE where  ID > 8356 AND FIRMA_ADI = 0 AND SENSOR = '07N' order by ARAC_SIRA_NO asc", {
                type: db.Sequelize.QueryTypes.SELECT,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    getKaynak: async () => {
        console.log(`getKaynak service function is called.`);

        const temp = await db.kaynakDB
            .query(
                "select TOP 200 * from QP_JIT_TABLE where TRANSFER_OK = 0 and (QP_ST = 2 OR QP_ST = 3)", {
                type: db.Sequelize.QueryTypes.SELECT,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    getDelmeUretim: async () => {
        console.log(`getDelmeUretim service function is called.`);

        const temp = await db.delmeDB
            .query(
                "select * from BDM_JIT_TABLE where TRANSFER_OK = 0  and BDM_ST = 2 and LEN(TAMPON_BARKOD) > 5", {
                type: db.Sequelize.QueryTypes.SELECT,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    getBoyahaneUretim: async () => {
        console.log(`getBoyahaneUretim service function is called.`);

        const temp = await db.boyahaneDB
            .query(
                "SELECT id AS asisID, MIKTAR as loading_parts_on_skid, BARKOD AS barcode, UNLOADING_TIME as unloading_time_stamp, STOCK AS STOKNO, WORK AS ISEMRI_NO FROM print WHERE STATUS = 1", {
                type: db.Sequelize.QueryTypes.SELECT,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    }, getBoyahaneUVTUretim: async () => {
        console.log(`getBoyahaneUVTUretim service function is called.`);

        const temp = await db.boyahaneDB
            .query(
                "select id,WORK,MIKTAR,STOCK,cycleTime,UNLOADING_TIME from print where uvtStatus = 3 ", {
                type: db.Sequelize.QueryTypes.SELECT,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    setDelmeBankoTransfer: (ID) => {
        console.log(`setDelmeBankoTransfer service function is called.`);

        return db.hatDB
            .query("update HAT_JIT_TABLE SET FIRMA_ADI = 1 where ID = :ID", {
                replacements: {
                    ID: ID,
                },
                type: db.Sequelize.QueryTypes.UPDATE,
            })
            .catch((err) => {
                throw err.message;
            });
    },
    kaynakUPDATE: async (paintB) => {
        console.log(`kaynakUPDATE service function is called.`);

        const temp = await db.kaynakDB
            .query(
                "update QP_JIT_TABLE SET TRANSFER_OK = 1 where TAMPON_BARKOD = :TAMPON_BARKOD", {
                replacements: {
                    TAMPON_BARKOD: paintB,
                },
                type: db.Sequelize.QueryTypes.UPDATE,
            }
            )
            .catch((err) => {
                throw err;
            });

        return temp;
    },
    getJit: async () => {
        console.log(`getJit service function is called.`);

        const temp = await db.jitDB
            .query(
                "SELECT id, banko_transfer, cdsg AS stockNumber, qnt AS productAmount, dora, STR_TO_DATE( CONCAT( SUBSTRING(dora, 5, 2), '.', SUBSTRING(dora, 3, 2), '.20', SUBSTRING(dora, 1, 2), ' ', SUBSTRING(dora, 7, 2), ':', SUBSTRING(dora, 9, 2) ), '%d.%m.%Y %H:%i' ) AS productionDate, CONCAT( SUBSTRING(dora, 7, 2), ':', SUBSTRING(dora, 9, 2) ) AS productionTime, etch AS productDescription, URUN_KODU AS productCode, TYPE AS productType, num_seq AS vehicleSequenceNumber, ISEMRI_NO AS workOrderNumber, CONCAT('ASJ', dtg_id) AS barcodeValue FROM coda_linea AS x LEFT JOIN ( SELECT URUN_KODU, MODEL, TAMPON_TIP, etch, TYPE FROM urun GROUP BY URUN_KODU ) AS y ON y.URUN_KODU = x.cdsg WHERE STR_TO_DATE(x.dora, '%y%m%d%H%i') > (NOW() - INTERVAL 2 WEEK) AND x.punt = 'D' AND y.TYPE = 'TAMPON' AND x.banko_transfer IN (0, 99) ORDER BY x.num_seq ASC", {
                type: db.Sequelize.QueryTypes.SELECT,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    }, getJitTemp: async () => {
        console.log(`getJitTempByType service function is called.`);

        const temp = await db.jitDB
            .query(
                "select * from coda_temp", {
                type: db.Sequelize.QueryTypes.SELECT
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    }, getJitTest: async () => {
        console.log(`getJit service function is called.`);
        const temp = await db.jitDB
            .query(
                `SELECT * FROM ( SELECT id, banko_transfer, cdsg AS stockNumber, qnt AS productAmount, dora, STR_TO_DATE( CONCAT( SUBSTRING(dora, 5, 2), '.', SUBSTRING(dora, 3, 2), '.20', SUBSTRING(dora, 1, 2), ' ', SUBSTRING(dora, 7, 2), ':', SUBSTRING(dora, 9, 2) ), '%d.%m.%Y %H:%i' ) AS productionDate, CONCAT( SUBSTRING(dora, 7, 2), ':', SUBSTRING(dora, 9, 2) ) AS productionTime, etch AS productDescription, URUN_KODU AS productCode, TYPE AS productType, num_seq AS vehicleSequenceNumber, ISEMRI_NO AS workOrderNumber, CONCAT('ASJ', dtg_id) AS barcodeValue FROM coda_linea AS x LEFT JOIN ( SELECT URUN_KODU, MODEL, TAMPON_TIP, etch, TYPE FROM urun GROUP BY URUN_KODU ) AS y ON y.URUN_KODU = x.cdsg WHERE x.created_at > (NOW() - INTERVAL 10 WEEK) AND x.punt = 'D' AND y.TYPE = 'TAMPON' AND x.banko_transfer = '0' ORDER BY x.id ASC LIMIT 6 ) a ORDER BY id DESC`, {
                type: db.Sequelize.QueryTypes.SELECT,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    // bilgehan canias başlangıç
    getJitTest_canias: async () => {
        console.log(`getJit_canias service function is called.`);
        const temp = await db.jitDB
            .query(
                `SELECT * FROM ( SELECT id, banko_transfer, cdsg AS stockNumber, qnt AS productAmount, dora, STR_TO_DATE( CONCAT( SUBSTRING(dora, 5, 2), '.', SUBSTRING(dora, 3, 2), '.20', SUBSTRING(dora, 1, 2), ' ', SUBSTRING(dora, 7, 2), ':', SUBSTRING(dora, 9, 2) ), '%d.%m.%Y %H:%i' ) AS productionDate, CONCAT( SUBSTRING(dora, 7, 2), ':', SUBSTRING(dora, 9, 2) ) AS productionTime, etch AS productDescription, URUN_KODU AS productCode, material, TYPE AS productType, num_seq AS vehicleSequenceNumber, ISEMRI_NO AS workOrderNumber, CONCAT('ASJ', dtg_id) AS barcodeValue FROM coda_linea AS x LEFT JOIN ( SELECT URUN_KODU, MODEL, TAMPON_TIP, etch, TYPE FROM urun GROUP BY URUN_KODU ) AS y ON y.URUN_KODU = x.cdsg WHERE x.created_at > (NOW() - INTERVAL 10 WEEK) AND x.punt = 'D' AND y.TYPE = 'TAMPON' AND x.banko_transfer = '0' ORDER BY x.id ASC LIMIT 6 ) a ORDER BY id DESC`, {
                type: db.Sequelize.QueryTypes.SELECT,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    // bilgehan canias bitiş
    getJitIskarta: async () => {
        console.log(`getJitIskarta service function is called.`);

        const temp = await db.jitDB
            .query(
                "SELECT id, banko_transfer, cdsg AS stockNumber, qnt AS productAmount, dora, STR_TO_DATE( CONCAT( SUBSTRING(dora, 5, 2), '.', SUBSTRING(dora, 3, 2), '.20', SUBSTRING(dora, 1, 2), ' ', SUBSTRING(dora, 7, 2), ':', SUBSTRING(dora, 9, 2) ), '%d.%m.%Y %H:%i' ) AS productionDate, CONCAT( SUBSTRING(dora, 7, 2), ':', SUBSTRING(dora, 9, 2) ) AS productionTime, etch AS productDescription, URUN_KODU AS productCode, TYPE AS productType, num_seq AS vehicleSequenceNumber, ISEMRI_NO AS workOrderNumber, CONCAT('ASJ', dtg_id) AS barcodeValue FROM coda_linea AS x LEFT JOIN ( SELECT URUN_KODU, MODEL, TAMPON_TIP, etch, TYPE FROM urun GROUP BY URUN_KODU ) AS y ON y.URUN_KODU = x.cdsg WHERE STR_TO_DATE(x.dora, '%y%m%d%H%i') > (NOW() - INTERVAL 2 WEEK) AND x.punt = 'D' AND y.TYPE = 'TAMPON' AND x.banko_transfer = '99' ORDER BY x.num_seq ASC", {
                type: db.Sequelize.QueryTypes.SELECT,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    // bilgehan canias başlangıç
    getJitIskarta_canias: async () => {
        console.log(`getJitIskarta_canias service function is called.`);


        const temp = await db.jitDB
            .query(
                "SELECT id, banko_transfer, cdsg AS stockNumber, material, qnt AS productAmount, dora, STR_TO_DATE( CONCAT( SUBSTRING(dora, 5, 2), '.', SUBSTRING(dora, 3, 2), '.20', SUBSTRING(dora, 1, 2), ' ', SUBSTRING(dora, 7, 2), ':', SUBSTRING(dora, 9, 2) ), '%d.%m.%Y %H:%i' ) AS productionDate, CONCAT( SUBSTRING(dora, 7, 2), ':', SUBSTRING(dora, 9, 2) ) AS productionTime, etch AS productDescription, URUN_KODU AS productCode, material, TYPE AS productType, num_seq AS vehicleSequenceNumber, ISEMRI_NO AS workOrderNumber, CONCAT('ASJ', dtg_id) AS barcodeValue FROM coda_linea AS x LEFT JOIN ( SELECT URUN_KODU, MODEL, TAMPON_TIP, etch, TYPE FROM urun GROUP BY URUN_KODU ) AS y ON y.URUN_KODU = x.cdsg WHERE STR_TO_DATE(x.dora, '%y%m%d%H%i') > (NOW() - INTERVAL 2 WEEK) AND x.punt = 'D' AND y.TYPE = 'TAMPON' AND x.banko_transfer = '99' ORDER BY x.num_seq ASC", {
                type: db.Sequelize.QueryTypes.SELECT,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    // bilgehan canias bitiş
    getJitType: async (cdsg) => {
        console.log(`getJitIskarta service function is called.`);

        const temp = await db.jitDB
            .query(
                "select TYPE from urun where URUN_KODU = :cdsg", {
                type: db.Sequelize.QueryTypes.SELECT,
                replacements: {
                    cdsg: cdsg
                },
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    deleteTempJit: async (id) => {
        console.log(`Delete Temp Jit service function is called.`);

        const temp = await db.jitDB
            .query(
                "delete from coda_temp where id = :id", {
                replacements: {
                    id: id
                },
                type: db.Sequelize.QueryTypes.UPDATE,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    updateJit: async (id, workCode) => {
        console.log(`updateJit service function is called.`);

        const temp = await db.jitDB
            .query(
                "update coda_linea SET banko_transfer = 1 , ISEMRI_NO = :ISEMRI_NO,transfer_date = NOW() where id = :id", {
                replacements: {
                    id: id,
                    ISEMRI_NO: workCode,
                },
                type: db.Sequelize.QueryTypes.UPDATE,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    // bilgehan canias başlangıç
    updateJit_canias: async (id, workCode) => {
        console.log(`updateJit_canias service function is called.`);

        const temp = await db.jitDB
            .query(
                "update coda_linea SET banko_transfer = 1 , ISEMRI_NO = :ISEMRI_NO,transfer_date = NOW() where id = :id", {
                replacements: {
                    id: id,
                    ISEMRI_NO: workCode,
                },
                type: db.Sequelize.QueryTypes.UPDATE,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    // bilgehan canias bitiş
    updateJitUretim: async (id) => {
        console.log(`updateJitUretim service function is called.`);

        const temp = await db.jitDB.query(
            "UPDATE coda_linea SET uretim_ok_date=NOW() ,uretim_ok = 100  WHERE id = :id", {
            replacements: {
                id: id,
            },
            type: db.Sequelize.QueryTypes.UPDATE,
        }
        );

        return temp;
    }, boyahaneUretimKaydet: async (data) => {
        await db.uretim.query(
            "INSERT INTO uretim_kayitlari (SICIL,MIKTAR,TEZGAH,CEVRIM_SURESI,ISEMRI_NO,uretim_saat,STOKNO,VARDIYA) VALUES (:SICIL,:MIKTAR,:TEZGAH,:CEVIRIM_SURESI,:ISEMRI_NO,:uretim_saat,:STOKNO,:VARDIYA)",
            {
                replacements: {
                    SICIL: 'BOS',
                    MIKTAR: data.MIKTAR,
                    TEZGAH: 'BOYAHANE',
                    CEVIRIM_SURESI: data.cycleTime,
                    ISEMRI_NO: data.WORK,
                    uretim_saat: data.UNLOADING_TIME,
                    STOKNO: data.STOCK || "",
                    VARDIYA: data.VARDIYA || "",
                },
                type: db.Sequelize.QueryTypes.INSERT,
            }
        );
    }, insertProduction: async (data) => {
        await db.uretim.query(
            "INSERT INTO uretim_kayitlari (SICIL,MIKTAR,TEZGAH,CEVRIM_SURESI,ISEMRI_NO,uretim_saat,STOKNO,VARDIYA) VALUES (:SICIL,:MIKTAR,:TEZGAH,:CEVIRIM_SURESI,:ISEMRI_NO,:uretim_saat,:STOKNO,:VARDIYA)",
            {
                replacements: {
                    SICIL: 'BOS',
                    MIKTAR: data.MIKTAR,
                    TEZGAH: data.TEZGAH,
                    CEVIRIM_SURESI: data.cycleTime,
                    ISEMRI_NO: data.WORK,
                    uretim_saat: data.UNLOADING_TIME,
                    STOKNO: data.STOCK || "",
                    VARDIYA: data.VARDIYA || "",
                },
                type: db.Sequelize.QueryTypes.INSERT,
            }
        );
    }, insertVwBarkod: async (data) => {
        await db.uretim.query(
            "INSERT INTO vw_barkod (ISEMRI_NO,TEZGAH,prevBarkod,nextBarkod,uretim_saat,STOKNO) values (:ISEMRI_NO,:TEZGAH,:prevBarkod,:nextBarkod,:uretim_saat,:STOKNO)", {
            replacements: {
                TEZGAH: data.TEZGAH,
                ISEMRI_NO: data.ISEMRI_NO,
                uretim_saat: data.TARIH_SAAT,
                STOKNO: data.STOKNO || "",
                prevBarkod: data.prevBarkod || "",
                nextBarkod: data.datanextBarkod || "",
            },
            type: db.Sequelize.QueryTypes.INSERT,
        }
        )
    },
    delmeUPDATE: async (paintB) => {
        console.log(`delmeUPDATE service function is called.`);

        const temp = await db.delmeDB
            .query(
                "update BDM_JIT_TABLE SET TRANSFER_OK = 1 where TAMPON_BARKOD = :TAMPON_BARKOD", {
                replacements: {
                    TAMPON_BARKOD: paintB,
                },
                type: db.Sequelize.QueryTypes.UPDATE,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    updateASIS: async (id, st) => {
        console.log(`updateASIS service function is called.`);

        const temp = await db.boyahaneDB
            .query("update print SET STATUS = 2 where ID = :id", {
                replacements: {
                    id: id,
                },
                type: db.Sequelize.QueryTypes.UPDATE,
            })
            .catch((err) => {
                throw err;
            });

        return temp;
    },
    updateBoyahaneUretim: async (id) => {
        console.log(`updateBoyahaneUretim service function is called.`);

        const temp = await db.boyahaneDB
            .query("update print SET uvtStatus = 1 where ID = :id", {
                replacements: {
                    id: id,
                },
                type: db.Sequelize.QueryTypes.UPDATE,
            })
            .catch((err) => {
                throw err;
            });

        return temp;
    },
    getLastJit: async () => {
        console.log(`getLastJit function is called.`);

        const temp = await db.jitDB
            .query("SELECT num_seq AS vehicleSequenceNumber FROM coda_linea AS x WHERE x.punt = 'D' and x.num_seq < 20000 and tip ='TAMPON' order by id desc LIMIT 1", {
                type: db.Sequelize.QueryTypes.SELECT,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    getJitWork: async (workID) => {
        console.log(`getJit service function is called.`);

        const temp = await db.jitDB
            .query(
                "SELECT id, banko_transfer, cdsg AS stockNumber, qnt AS productAmount, dora, CONCAT( SUBSTRING(dora, 5, 2), '.', SUBSTRING(dora, 3, 2), '.20', SUBSTRING(dora, 1, 2), ' ', SUBSTRING(dora, 7, 2), ':', SUBSTRING(dora, 9, 2) ) AS productionDate, CONCAT( SUBSTRING(dora, 7, 2), ':', SUBSTRING(dora, 9, 2) ) AS productionTime, etch AS productDescription, URUN_KODU AS productCode, TYPE AS productType, num_seq AS vehicleSequenceNumber, ISEMRI_NO AS workOrderNumber, CONCAT('ASJ', dtg_id) AS barcodeValue , cha_num FROM coda_linea AS x LEFT JOIN ( SELECT URUN_KODU, MODEL, TAMPON_TIP, etch, TYPE FROM urun GROUP BY URUN_KODU ) AS y ON y.URUN_KODU = x.cdsg WHERE STR_TO_DATE(x.dora, '%y%m%d%H%i') > (NOW() - INTERVAL 2 month) AND x.punt = 'D' AND TYPE = 'TAMPON' AND ISEMRI_NO = :workID order by id desc", {
                type: db.Sequelize.QueryTypes.SELECT,
                replacements: {
                    workID: workID,
                },
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    }, getConnectorJIT: async () => {

        console.log(`getConnectorJIT service function is called.`);

        const temp = await db.connectorDB
            .query("SELECT Vehicle_PartNumbersSection.ID, SEQNUM, CURSTA, PNCODE, PNDESC, Vehicle_PartNumbersSection.CISNUM,VINCHA, PNCODE, PNDESC, SUPCOD, Vehicle_PartNumbersSection.[TIMESTAMP], Vehicle_PartNumbersSection.MES2SUP_ID, convert(varchar, Vehicle_OrderSection.[TIMESTAMP], 12) + FORMAT(DATEPART(HOUR, Vehicle_OrderSection.[TIMESTAMP]), '00') + FORMAT(DATEPART(MINUTE, Vehicle_OrderSection.[TIMESTAMP]), '00')  as DORA FROM dbo.Vehicle_PartNumbersSection LEFT JOIN dbo.Vehicle_OrderSection ON dbo.Vehicle_PartNumbersSection.MES2SUP_ID = dbo.Vehicle_OrderSection.MES2SUP_ID LEFT JOIN dbo.Vehicle_CisSection ON dbo.Vehicle_CisSection.MES2SUP_ID = dbo.Vehicle_OrderSection.MES2SUP_ID WHERE CURSTA = 'D' and COMMID is null ORDER BY SEQNUM", {
                type: db.Sequelize.QueryTypes.SELECT,

            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;


    }, getConnectorJITv2: async () => {

        console.log(`getConnectorJIT service function is called.`);

        const temp = await db.connectorDB
            .query("SELECT ISNULL( Vehicle_PartNumbersSection.ID, dbo.Vehicle_CisSection.ID ) AS ID, dbo.Vehicle_CisSection.SEQNUM, dbo.Vehicle_CisSection.CURSTA, dbo.Vehicle_PartNumbersSection.PNCODE, dbo.Vehicle_PartNumbersSection.PNDESC, dbo.Vehicle_CisSection.CISNUM, dbo.Vehicle_CisSection.VINCHA, dbo.Vehicle_PartNumbersSection.SUPCOD, EXTCOD, INTCOD, Vehicle_CisSection.MODCOD, dbo.Vehicle_CisSection.[TIMESTAMP], dbo.Vehicle_CisSection.MES2SUP_ID, CONVERT ( VARCHAR, Vehicle_CisSection.[TIMESTAMP], 12 ) + FORMAT ( DATEPART( HOUR, Vehicle_CisSection.[TIMESTAMP] ), '00' ) + FORMAT ( DATEPART( MINUTE, Vehicle_CisSection.[TIMESTAMP] ), '00' ) AS DORA, dbo.Vehicle_CisSection.ID AS CISID FROM dbo.Vehicle_CisSection FULL OUTER JOIN dbo.Vehicle_PartNumbersSection ON dbo.Vehicle_PartNumbersSection.CISNUM = dbo.Vehicle_CisSection.CISNUM INNER JOIN dbo.Vehicle_SincomSection ON dbo.Vehicle_SincomSection.CISNUM = dbo.Vehicle_CisSection.CISNUM WHERE dbo.Vehicle_CisSection.CURSTA = 'D' AND dbo.Vehicle_CisSection.[TIMESTAMP] > '2023-08-10' AND SEQNUM < 20000 AND FLGTRA IS NULL AND Vehicle_SincomSection.MODCOD IN (356, 357) ORDER BY dbo.Vehicle_CisSection.SEQNUM ASC", {
                type: db.Sequelize.QueryTypes.SELECT,

            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;


    }, saveToJIT: async (
        PART_ID,
        ARAC_SIRA_NO,
        CURSTA,
        URUN_KODU,
        TANIM,
        CISNUM,
        SUPCOD,
        TIME_STAMP,
        MES2SUP_ID,
        DORA
    ) => {
        try {
            console.log(`saveToJIT service function is called.`);

            const temp = await db.jitDB
                .query(
                    "INSERT INTO coda_linea (num_seq,cdsg,MES2SUP_ID,dtg_id,DORA,uretim_ok,qnt,PUNT,tip_rfr,tip) VALUES (:num_seq,:cdsg,:MES2SUP_ID,:dtg_id,:DORA,'0', '1', 'D',0,(select TYPE from urun where URUN_KODU = :cdsg)) ", {
                    replacements: {
                        num_seq: ARAC_SIRA_NO,
                        cdsg: URUN_KODU,
                        MES2SUP_ID: MES2SUP_ID,
                        dtg_id: PART_ID,
                        DORA: DORA
                    },
                    type: db.Sequelize.QueryTypes.INSERT,
                }
                )
                .catch((err) => {
                    throw err.message;
                });

            return temp;
        } catch (err) {
            throw err;
        }
    }, saveToJITv2: async (
        PART_ID,
        ARAC_SIRA_NO,
        CURSTA,
        URUN_KODU,
        TANIM,
        CISNUM,
        SUPCOD,
        TIME_STAMP,
        MES2SUP_ID,
        DORA, color
    ) => {
        try {
            console.log(`saveToJITv2 service function is called.`);

            const temp = await db.jitDB
                .query(
                    "INSERT INTO coda_linea (num_seq,cdsg,MES2SUP_ID,dtg_id,DORA,color,uretim_ok,qnt,PUNT,tip_rfr,tip) VALUES (:num_seq,:cdsg,:MES2SUP_ID,:dtg_id,:DORA,:color,'0', '1', 'D',0,(select TYPE from urun where URUN_KODU = :cdsg)) ", {
                    replacements: {
                        num_seq: ARAC_SIRA_NO,
                        cdsg: URUN_KODU,
                        MES2SUP_ID: MES2SUP_ID,
                        dtg_id: PART_ID,
                        DORA: DORA,
                        color: color
                    },
                    type: db.Sequelize.QueryTypes.INSERT,
                }
                )
                .catch((err) => {
                    throw err.message;
                });

            return temp;
        } catch (err) {
            throw err;
        }
    }, saveToTemp: async (
        PART_ID,
        ARAC_SIRA_NO,
        CURSTA,
        URUN_KODU,
        TANIM,
        CISNUM,
        SUPCOD,
        TIME_STAMP,
        MES2SUP_ID,
        DORA
    ) => {
        try {
            console.log(`saveToTemp service function is called.`);

            const temp = await db.jitDB
                .query(
                    "INSERT INTO coda_temp (num_seq,cdsg,MES2SUP_ID,dtg_id,DORA,uretim_ok,qnt,PUNT,tip_rfr,tip) VALUES (:num_seq,:cdsg,:MES2SUP_ID,:dtg_id,:DORA,'0', '1', 'D',0,(select TYPE from urun where URUN_KODU = :cdsg)) ", {
                    replacements: {
                        num_seq: ARAC_SIRA_NO,
                        cdsg: URUN_KODU,
                        MES2SUP_ID: MES2SUP_ID,
                        dtg_id: PART_ID,
                        DORA: DORA
                    },
                    type: db.Sequelize.QueryTypes.INSERT,
                }
                )
                .catch((err) => {
                    throw err.message;
                });

            return temp;
        } catch (err) {
            throw err;
        }
    },
    updateConnector: async (id) => {
        console.log(`update Connector service function is called.`);

        const temp = await db.connectorDB
            .query(
                "update Vehicle_PartNumbersSection SET COMMID = 1 where id = :id", {
                replacements: {
                    id: id
                },
                type: db.Sequelize.QueryTypes.UPDATE,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    updateConnectorV2: async (id) => {
        console.log(`update Connector service function is called.`);

        const temp = await db.connectorDB
            .query(
                "update Vehicle_CisSection set FLGTRA = 1 where id = :id", {
                replacements: {
                    id: id
                },
                type: db.Sequelize.QueryTypes.UPDATE,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },

    getVwSpoilerKapamaUretim: async () => {
        console.log(`getVwSpoilerKapamaUretim service function is called.`);

        const temp = await db.vwSpoilerKapama
            .query("SELECT * from PARCA_DURUM WHERE UVT_AKTAR = 0", {
                type: db.Sequelize.QueryTypes.SELECT,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    setVwSpoilerKapamaTransfer: (ID, ST = 1) => {
        console.log(`setVwSpoilerKapamaTransfer service function is called.`);

        return db.vwSpoilerKapama
            .query("update ISTASYON_4_TABLO SET UVT_AKTAR = :ST where ID = :ID", {
                replacements: {
                    ID: ID,
                    ST: ST
                },
                type: db.Sequelize.QueryTypes.UPDATE,
            })
            .catch((err) => {
                throw err.message;
            });
    }, getJITOrder: async () => {

        console.log(`getJITOrder service function is called.`);

        const temp = await db.connectorDB
            .query("select *,CONVERT ( VARCHAR, [TIMESTAMP], 12 ) + FORMAT ( DATEPART( HOUR, [TIMESTAMP] ), '00' ) + FORMAT ( DATEPART( MINUTE, [TIMESTAMP] ), '00' ) AS DORA from [JIT_ORDER DETAIL] where SEQNUM != 0 AND SEQNUM < 20000 AND TRANSFER_DATE IS NULL order by [TIMESTAMP];", {
                type: db.Sequelize.QueryTypes.SELECT,

            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;


    }, getJITOrderDetail: async (MES2SUP_ID) => {

        console.log(`getJITOrder service function is called.`);

        const temp = await db.connectorDB
            .query("select *,CONVERT ( VARCHAR, [TIMESTAMP], 12 ) + FORMAT ( DATEPART( HOUR, [TIMESTAMP] ), '00' ) + FORMAT ( DATEPART( MINUTE, [TIMESTAMP] ), '00' ) AS DORA from [JIT_ORDER DETAIL] where SEQNUM != 0 AND SEQNUM < 20000 AND TRANSFER_DATE IS NULL;", {
                type: db.Sequelize.QueryTypes.SELECT,
                replacements: {
                    MES2SUP_ID: MES2SUP_ID
                },

            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;


    }, updateOrder: async (MES2SUP_ID, status) => {
        console.log(`update Connector service function is called.`);

        const temp = await db.connectorDB
            .query(
                "update JIT_ORDER SET FLAG = :status where MES2SUP_ID = :MES2SUP_ID", {
                replacements: {
                    MES2SUP_ID: MES2SUP_ID,
                    status: status

                },
                type: db.Sequelize.QueryTypes.UPDATE,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    }, updateOrderDetail: async (id, seqnum, cisnum, chanum, pncode, pndesc) => {
        console.log(`update Connector service function is called.`);

        const temp = await db.connectorDB
            .query(
                "UPDATE [ConnectorDB].[dbo].[JIT_ORDER DETAIL] SET [TRANSFER_DATE]=getdate() WHERE ID = :ID OR ( SEQNUM = :seqnum AND CISNUM = :cisnum AND CHANUM = :chanum AND PNCODE = :pncode AND PNDESC = :pndesc)", {
                replacements: {
                    ID: id,
                    seqnum: seqnum,
                    cisnum: cisnum,
                    chanum: chanum,
                    pncode: pncode,
                    pndesc: pndesc
                },
                type: db.Sequelize.QueryTypes.UPDATE,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    }, saveToJITv3: async (
        PART_ID,
        ARAC_SIRA_NO,
        CURSTA,
        URUN_KODU,
        TANIM,
        CISNUM,
        SUPCOD,
        TIME_STAMP,
        MES2SUP_ID,
        DORA, color,
        CHANUM
    ) => {
        try {
            console.log(`saveToJITv3 service function is called.`);

            const temp = await db.jitDB
                .query(
                    "INSERT INTO coda_linea (num_seq,cdsg,MES2SUP_ID,dtg_id,DORA,color,uretim_ok,qnt,PUNT,tip_rfr,tip,cha_num) VALUES (:num_seq,:cdsg,:MES2SUP_ID,:dtg_id,:DORA,:color,'0', '1', 'D',0,(select TYPE from urun where URUN_KODU = :cdsg),:cha_num) ", {
                    replacements: {
                        num_seq: ARAC_SIRA_NO,
                        cdsg: URUN_KODU,
                        MES2SUP_ID: MES2SUP_ID,
                        dtg_id: PART_ID,
                        DORA: DORA,
                        color: color,
                        cha_num: CHANUM
                    },
                    type: db.Sequelize.QueryTypes.INSERT,
                }
                )
                .catch((err) => {
                    throw err.message;
                });

            return temp;
        } catch (err) {
            throw err;
        }
    },
    // bilgehan canias başlangıç
    saveToJITv3_canias: async (
        PART_ID,
        ARAC_SIRA_NO,
        CURSTA,
        URUN_KODU,
        TANIM,
        CISNUM,
        SUPCOD,
        TIME_STAMP,
        MES2SUP_ID,
        DORA,
        color,
        CHANUM
    ) => {
        try {
            // 0) MATERIAL'ı önceden çek
            const materialRow = await db.caniasDB.query(
                "SELECT MATERIAL FROM IASMATBASIC WHERE DRAWNUM LIKE :DRAWNUM",
                {
                    replacements: { DRAWNUM: `%${URUN_KODU}%` },
                    type: db.Sequelize.QueryTypes.SELECT
                }
            );


            // optional chaining yerine klasik kontroller:
            let material = null;
            if (materialRow && materialRow.length > 0 && materialRow[0].MATERIAL) {
                material = materialRow[0].MATERIAL;
            }

            // MySQL tarafındaki varchar(30) için güvenli kısaltma
            const materialForMySQL = material ? material.substring(0, 30) : null;

            // 1) INSERT (material kolonunu dahil ettik)
            const insertSql =
                "INSERT INTO coda_linea " +
                "(num_seq, cdsg, MES2SUP_ID, dtg_id, DORA, color, uretim_ok, qnt, PUNT, tip_rfr, tip, cha_num, material) " +
                "VALUES " +
                "(:num_seq, :cdsg, :MES2SUP_ID, :dtg_id, :DORA, :color, '0', '1', 'D', 0, " +
                "(SELECT TYPE FROM urun WHERE URUN_KODU = :cdsg), :cha_num, :material)";

            const insertResp = await db.jitDB.query(insertSql, {
                replacements: {
                    num_seq: ARAC_SIRA_NO,
                    cdsg: URUN_KODU,
                    MES2SUP_ID: MES2SUP_ID,
                    dtg_id: PART_ID,
                    DORA: DORA,
                    color: color,
                    cha_num: CHANUM,
                    material: materialForMySQL // null olabilir, sorun değil
                },
                type: db.Sequelize.QueryTypes.INSERT
            });

            // Sequelize sürüm/driver farklarına dayanıklı insertId çıkarımı
            let insertedId = null;
            const result = insertResp && insertResp[0];
            const metadata = insertResp && insertResp[1];

            if (metadata && typeof metadata === 'object' && metadata.insertId) {
                insertedId = metadata.insertId;
            } else if (result && typeof result === 'object' && result.insertId) {
                insertedId = result.insertId;
            }
            if (!insertedId) {
                const lastIdRows = await db.jitDB.query("SELECT LAST_INSERT_ID() AS id", {
                    type: db.Sequelize.QueryTypes.SELECT
                });
                if (lastIdRows && lastIdRows.length > 0) {
                    insertedId = lastIdRows[0].id;
                }
            }

            console.log("Inserted ID (resolved):", insertedId);

            // dönüş
            return {
                insertedId,
                material: material || null
            };
        } catch (err) {
            console.error(err);
            throw err;
        }
    },
    // bilgehan canias bitiş
    getVwRLineKapamaUretim: async () => {
        console.log(`getVwSpoilerKapamaUretim service function is called.`);

        const temp = await db.vwRLine
            .query("SELECT * from R_LINE_TABLO WHERE UVT_AKTAR = 0 AND GENEL_DURUM = 1", {
                type: db.Sequelize.QueryTypes.SELECT,
            }
            )
            .catch((err) => {
                throw err.message;
            });

        return temp;
    },
    setVwRLineKapamaTransfer: (ID, ST = 1) => {
        console.log(`setVwSpoilerKapamaTransfer service function is called.`);

        return db.vwRLine
            .query("update R_LINE_TABLO SET UVT_AKTAR = :ST where ID = :ID", {
                replacements: {
                    ID: ID,
                    ST: ST
                },
                type: db.Sequelize.QueryTypes.UPDATE,
            })
            .catch((err) => {
                throw err.message;
            });
    }, insertPolish: async (data) => {
        await db.localDB.query(
            "INSERT INTO tamponhatti.vwspoiler_boyahane (id, modelType, colorCode, paintB, stockCode, worksCode, status, pTime) VALUES (NULL, :modelType, :colorCode, :paintB, :stockCode, :worksCode, 1, :pTime)",
            {
                replacements: {
                    modelType: data.modelType,
                    colorCode: data.colorCode,
                    paintB: data.paintB,
                    stockCode: data.stockCode,
                    worksCode: data.worksCode,
                    pTime: data.pTime
                },
                type: db.Sequelize.QueryTypes.INSERT,
            }
        );
    }
    // , insertTamponHattiBoyahane: async (data) =>{
    //     await db.localDB.query(
    //         "INSERT INTO tamponhatti.vwspoiler_boyahane (id, modelType, colorCode, paintB, stockCode, worksCode, status, pTime) VALUES (NULL, :modelType, :colorCode, :paintB, :stockCode, :worksCode, 1, :pTime)",
    //         {
    //           replacements: {
    //             modelType: data.modelType, 
    //             colorCode: data.colorCode, 
    //             paintB: data.paintB, 
    //             stockCode: data.stockCode, 
    //             worksCode: data.worksCode,
    //             pTime: data.pTime
    //           },
    //           type: db.Sequelize.QueryTypes.INSERT,
    //         }
    //       );
    // }







};