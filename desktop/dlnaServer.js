const dgram = require('node:dgram');
const crypto = require('node:crypto');

const SSDP_MULTICAST_ADDR = '239.255.255.250';
const SSDP_PORT = 1900;
const ANNOUNCE_INTERVAL_MS = 30000;
const MAX_SOAP_BYTES = 128 * 1024;

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeXml(str) {
  return String(str || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function extractTag(xml, tagName) {
  const safe = tagName.replace(/[^a-zA-Z0-9:_-]/g, '');
  const re = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${safe}[^>]*>([\\s\\S]*?)</(?:[a-zA-Z0-9_-]+:)?${safe}>`, 'i');
  const m = re.exec(xml);
  return m ? m[1].trim() : '';
}

function isAllowedMediaUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function detectMediaKind(url, metaXml) {
  const upnpClass = extractTag(metaXml, 'class').toLowerCase();
  if (upnpClass.includes('imageitem')) return 'image';
  if (upnpClass.includes('audioitem')) return 'audio';
  if (upnpClass.includes('videoitem')) return 'video';
  const clean = String(url || '').split('?')[0].toLowerCase();
  if (/\.(jpe?g|png|webp|gif|bmp)$/.test(clean)) return 'image';
  if (/\.(mp3|wav|aac|flac|ogg|m4a)$/.test(clean)) return 'audio';
  return 'video';
}

function readTextBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) {
        reject(new Error('too_large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendXml(res, statusCode, xml) {
  const buf = Buffer.from(xml, 'utf8');
  res.writeHead(statusCode, {
    'Content-Type': 'text/xml; charset="utf-8"',
    'Content-Length': buf.length,
    'Cache-Control': 'no-cache',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, SUBSCRIBE, UNSUBSCRIBE',
    'Access-Control-Allow-Headers': 'Content-Type, SOAPACTION, SID, TIMEOUT, NT, CALLBACK',
  });
  res.end(buf);
}

function soapReply(serviceType, actionName, innerXml) {
  return (
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">' +
    '<s:Body>' +
    `<u:${actionName}Response xmlns:u="${serviceType}">${innerXml}</u:${actionName}Response>` +
    '</s:Body></s:Envelope>'
  );
}

function createDlnaRenderer({ getName, getPort, getLocalIps, onEvent }) {
  const udn = crypto.randomUUID();
  const deviceType = 'urn:schemas-upnp-org:device:MediaRenderer:1';
  const avType = 'urn:schemas-upnp-org:service:AVTransport:1';
  const rcType = 'urn:schemas-upnp-org:service:RenderingControl:1';
  const cmType = 'urn:schemas-upnp-org:service:ConnectionManager:1';

  const state = {
    currentUri: '',
    currentMeta: '',
    transportState: 'STOPPED',
    volume: 100,
    mute: 0,
  };

  let ssdpSocket = null;
  let announceTimer = null;

  function buildDescriptionXml(hostHeader) {
    const name = escapeXml(getName() || 'AirCast Receiver');
    const base = `http://${hostHeader}`;
    return [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<root xmlns="urn:schemas-upnp-org:device-1-0">',
      '<specVersion><major>1</major><minor>0</minor></specVersion>',
      `<URLBase>${escapeXml(base)}</URLBase>`,
      '<device>',
      `<deviceType>${deviceType}</deviceType>`,
      `<friendlyName>${name}</friendlyName>`,
      '<manufacturer>AirCast</manufacturer>',
      '<modelName>AirCast DLNA Renderer</modelName>',
      `<UDN>uuid:${udn}</UDN>`,
      '<serviceList>',
      `<service><serviceType>${avType}</serviceType><serviceId>urn:upnp-org:serviceId:AVTransport</serviceId><SCPDURL>/dlna/AVTransport.xml</SCPDURL><controlURL>/dlna/AVTransport/control</controlURL><eventSubURL>/dlna/AVTransport/event</eventSubURL></service>`,
      `<service><serviceType>${rcType}</serviceType><serviceId>urn:upnp-org:serviceId:RenderingControl</serviceId><SCPDURL>/dlna/RenderingControl.xml</SCPDURL><controlURL>/dlna/RenderingControl/control</controlURL><eventSubURL>/dlna/RenderingControl/event</eventSubURL></service>`,
      `<service><serviceType>${cmType}</serviceType><serviceId>urn:upnp-org:serviceId:ConnectionManager</serviceId><SCPDURL>/dlna/ConnectionManager.xml</SCPDURL><controlURL>/dlna/ConnectionManager/control</controlURL><eventSubURL>/dlna/ConnectionManager/event</eventSubURL></service>`,
      '</serviceList>',
      '</device>',
      '</root>',
    ].join('');
  }

  function buildSimpleScpd(actions, stateVars) {
    const actionXml = actions
      .map(
        (a) =>
          `<action><name>${a.name}</name>${
            a.args.length
              ? `<argumentList>${a.args
                  .map(
                    ([n, dir, rv]) =>
                      `<argument><name>${n}</name><direction>${dir}</direction><relatedStateVariable>${rv}</relatedStateVariable></argument>`
                  )
                  .join('')}</argumentList>`
              : ''
          }</action>`
      )
      .join('');
    const varsXml = stateVars
      .map(
        ([name, dataType]) =>
          `<stateVariable sendEvents="no"><name>${name}</name><dataType>${dataType}</dataType></stateVariable>`
      )
      .join('');
    return `<?xml version="1.0" encoding="utf-8"?><scpd xmlns="urn:schemas-upnp-org:service-1-0"><specVersion><major>1</major><minor>0</minor></specVersion><actionList>${actionXml}</actionList><serviceStateTable>${varsXml}</serviceStateTable></scpd>`;
  }

  const avScpd = buildSimpleScpd(
    [
      {
        name: 'SetAVTransportURI',
        args: [
          ['InstanceID', 'in', 'A_ARG_TYPE_InstanceID'],
          ['CurrentURI', 'in', 'AVTransportURI'],
          ['CurrentURIMetaData', 'in', 'AVTransportURIMetaData'],
        ],
      },
      {
        name: 'SetNextAVTransportURI',
        args: [
          ['InstanceID', 'in', 'A_ARG_TYPE_InstanceID'],
          ['NextURI', 'in', 'AVTransportURI'],
          ['NextURIMetaData', 'in', 'AVTransportURIMetaData'],
        ],
      },
      {
        name: 'Play',
        args: [
          ['InstanceID', 'in', 'A_ARG_TYPE_InstanceID'],
          ['Speed', 'in', 'TransportPlaySpeed'],
        ],
      },
      { name: 'Pause', args: [['InstanceID', 'in', 'A_ARG_TYPE_InstanceID']] },
      { name: 'Stop', args: [['InstanceID', 'in', 'A_ARG_TYPE_InstanceID']] },
      {
        name: 'Seek',
        args: [
          ['InstanceID', 'in', 'A_ARG_TYPE_InstanceID'],
          ['Unit', 'in', 'A_ARG_TYPE_SeekMode'],
          ['Target', 'in', 'A_ARG_TYPE_SeekTarget'],
        ],
      },
      {
        name: 'GetTransportInfo',
        args: [
          ['InstanceID', 'in', 'A_ARG_TYPE_InstanceID'],
          ['CurrentTransportState', 'out', 'TransportState'],
          ['CurrentTransportStatus', 'out', 'TransportStatus'],
          ['CurrentSpeed', 'out', 'TransportPlaySpeed'],
        ],
      },
      {
        name: 'GetMediaInfo',
        args: [
          ['InstanceID', 'in', 'A_ARG_TYPE_InstanceID'],
          ['NrTracks', 'out', 'NumberOfTracks'],
          ['MediaDuration', 'out', 'CurrentMediaDuration'],
          ['CurrentURI', 'out', 'AVTransportURI'],
          ['CurrentURIMetaData', 'out', 'AVTransportURIMetaData'],
        ],
      },
      {
        name: 'GetPositionInfo',
        args: [
          ['InstanceID', 'in', 'A_ARG_TYPE_InstanceID'],
          ['Track', 'out', 'CurrentTrack'],
          ['TrackDuration', 'out', 'CurrentTrackDuration'],
          ['TrackMetaData', 'out', 'CurrentTrackMetaData'],
          ['TrackURI', 'out', 'CurrentTrackURI'],
          ['RelTime', 'out', 'RelativeTimePosition'],
          ['AbsTime', 'out', 'AbsoluteTimePosition'],
        ],
      },
    ],
    [
      ['A_ARG_TYPE_InstanceID', 'ui4'],
      ['A_ARG_TYPE_SeekMode', 'string'],
      ['A_ARG_TYPE_SeekTarget', 'string'],
      ['AVTransportURI', 'string'],
      ['AVTransportURIMetaData', 'string'],
      ['TransportState', 'string'],
      ['TransportStatus', 'string'],
      ['TransportPlaySpeed', 'string'],
      ['NumberOfTracks', 'ui4'],
      ['CurrentMediaDuration', 'string'],
      ['CurrentTrack', 'ui4'],
      ['CurrentTrackDuration', 'string'],
      ['CurrentTrackMetaData', 'string'],
      ['CurrentTrackURI', 'string'],
      ['RelativeTimePosition', 'string'],
      ['AbsoluteTimePosition', 'string'],
    ]
  );

  const rcScpd = buildSimpleScpd(
    [
      {
        name: 'GetVolume',
        args: [
          ['InstanceID', 'in', 'A_ARG_TYPE_InstanceID'],
          ['Channel', 'in', 'A_ARG_TYPE_Channel'],
          ['CurrentVolume', 'out', 'Volume'],
        ],
      },
      {
        name: 'SetVolume',
        args: [
          ['InstanceID', 'in', 'A_ARG_TYPE_InstanceID'],
          ['Channel', 'in', 'A_ARG_TYPE_Channel'],
          ['DesiredVolume', 'in', 'Volume'],
        ],
      },
      {
        name: 'GetMute',
        args: [
          ['InstanceID', 'in', 'A_ARG_TYPE_InstanceID'],
          ['Channel', 'in', 'A_ARG_TYPE_Channel'],
          ['CurrentMute', 'out', 'Mute'],
        ],
      },
      {
        name: 'SetMute',
        args: [
          ['InstanceID', 'in', 'A_ARG_TYPE_InstanceID'],
          ['Channel', 'in', 'A_ARG_TYPE_Channel'],
          ['DesiredMute', 'in', 'Mute'],
        ],
      },
    ],
    [
      ['A_ARG_TYPE_InstanceID', 'ui4'],
      ['A_ARG_TYPE_Channel', 'string'],
      ['Volume', 'ui2'],
      ['Mute', 'boolean'],
    ]
  );

  const cmScpd = buildSimpleScpd(
    [
      {
        name: 'GetProtocolInfo',
        args: [
          ['Source', 'out', 'SourceProtocolInfo'],
          ['Sink', 'out', 'SinkProtocolInfo'],
        ],
      },
      {
        name: 'GetCurrentConnectionIDs',
        args: [['ConnectionIDs', 'out', 'CurrentConnectionIDs']],
      },
      {
        name: 'GetCurrentConnectionInfo',
        args: [
          ['ConnectionID', 'in', 'A_ARG_TYPE_ConnectionID'],
          ['Status', 'out', 'A_ARG_TYPE_ConnectionStatus'],
        ],
      },
    ],
    [
      ['SourceProtocolInfo', 'string'],
      ['SinkProtocolInfo', 'string'],
      ['CurrentConnectionIDs', 'string'],
      ['A_ARG_TYPE_ConnectionID', 'i4'],
      ['A_ARG_TYPE_ConnectionStatus', 'string'],
    ]
  );

  const sinkProtocols = [
    'http-get:*:video/mp4:*',
    'http-get:*:video/webm:*',
    'http-get:*:video/x-matroska:*',
    'http-get:*:video/*:*',
    'http-get:*:image/jpeg:*',
    'http-get:*:image/png:*',
    'http-get:*:image/webp:*',
    'http-get:*:image/*:*',
    'http-get:*:audio/mpeg:*',
    'http-get:*:audio/mp4:*',
    'http-get:*:audio/*:*',
  ].join(',');

  function emit(evt) {
    if (typeof onEvent === 'function') {
      try {
        onEvent(evt);
      } catch {}
    }
  }

  async function handleRequest(req, res, pathname) {
    if (!pathname || !pathname.startsWith('/dlna/')) return false;

    if (req.method === 'OPTIONS') {
      sendXml(res, 204, '');
      return true;
    }

    if (req.method === 'SUBSCRIBE' || req.method === 'UNSUBSCRIBE') {
      const sid = req.headers.sid || `uuid:${crypto.randomUUID()}`;
      res.writeHead(200, {
        SID: sid,
        TIMEOUT: 'Second-1800',
        'Content-Length': 0,
      });
      res.end();
      return true;
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      if (pathname === '/dlna/description.xml') {
        const ips = getLocalIps();
        const fallbackHost = `${ips[0] || '127.0.0.1'}:${getPort()}`;
        sendXml(res, 200, buildDescriptionXml(req.headers.host || fallbackHost));
        return true;
      }
      if (pathname === '/dlna/AVTransport.xml') {
        sendXml(res, 200, avScpd);
        return true;
      }
      if (pathname === '/dlna/RenderingControl.xml') {
        sendXml(res, 200, rcScpd);
        return true;
      }
      if (pathname === '/dlna/ConnectionManager.xml') {
        sendXml(res, 200, cmScpd);
        return true;
      }
      sendXml(res, 404, '');
      return true;
    }

    if (req.method === 'POST') {
      let body = '';
      try {
        body = await readTextBody(req, MAX_SOAP_BYTES);
      } catch {
        sendXml(res, 400, '');
        return true;
      }

      const soapActionHeader = String(req.headers.soapaction || '').replace(/["']/g, '');
      const action = soapActionHeader.includes('#')
        ? soapActionHeader.split('#').pop().trim()
        : '';

      if (pathname === '/dlna/AVTransport/control') {
        if (action === 'SetAVTransportURI') {
          const uri = unescapeXml(extractTag(body, 'CurrentURI'));
          const metaRaw = unescapeXml(extractTag(body, 'CurrentURIMetaData'));
          if (isAllowedMediaUrl(uri)) {
            const mediaKind = detectMediaKind(uri, metaRaw);
            const title = unescapeXml(extractTag(metaRaw, 'title')).slice(0, 64) || 'DLNA Cast';
            state.currentUri = uri;
            state.currentMeta = metaRaw;
            state.transportState = 'PLAYING';
            emit({
              type: 'dlna:play',
              url: uri,
              title,
              mediaKind,
              senderName: title,
            });
          }
          sendXml(res, 200, soapReply(avType, 'SetAVTransportURI', ''));
          return true;
        }
        if (action === 'SetNextAVTransportURI') {
          sendXml(res, 200, soapReply(avType, 'SetNextAVTransportURI', ''));
          return true;
        }
        if (action === 'Play') {
          if (state.currentUri) {
            state.transportState = 'PLAYING';
            emit({ type: 'dlna:control', action: 'play' });
          }
          sendXml(res, 200, soapReply(avType, 'Play', ''));
          return true;
        }
        if (action === 'Pause') {
          state.transportState = 'PAUSED_PLAYBACK';
          emit({ type: 'dlna:control', action: 'pause' });
          sendXml(res, 200, soapReply(avType, 'Pause', ''));
          return true;
        }
        if (action === 'Stop') {
          state.transportState = 'STOPPED';
          emit({ type: 'dlna:control', action: 'stop' });
          sendXml(res, 200, soapReply(avType, 'Stop', ''));
          return true;
        }
        if (action === 'Seek') {
          sendXml(res, 200, soapReply(avType, 'Seek', ''));
          return true;
        }
        if (action === 'GetTransportInfo') {
          sendXml(
            res,
            200,
            soapReply(
              avType,
              'GetTransportInfo',
              `<CurrentTransportState>${state.transportState}</CurrentTransportState><CurrentTransportStatus>OK</CurrentTransportStatus><CurrentSpeed>1</CurrentSpeed>`
            )
          );
          return true;
        }
        if (action === 'GetMediaInfo') {
          sendXml(
            res,
            200,
            soapReply(
              avType,
              'GetMediaInfo',
              `<NrTracks>${state.currentUri ? 1 : 0}</NrTracks><MediaDuration>00:00:00</MediaDuration><CurrentURI>${escapeXml(state.currentUri)}</CurrentURI><CurrentURIMetaData>${escapeXml(state.currentMeta)}</CurrentURIMetaData>`
            )
          );
          return true;
        }
        if (action === 'GetPositionInfo') {
          sendXml(
            res,
            200,
            soapReply(
              avType,
              'GetPositionInfo',
              `<Track>${state.currentUri ? 1 : 0}</Track><TrackDuration>00:00:00</TrackDuration><TrackMetaData>${escapeXml(state.currentMeta)}</TrackMetaData><TrackURI>${escapeXml(state.currentUri)}</TrackURI><RelTime>00:00:00</RelTime><AbsTime>00:00:00</AbsTime>`
            )
          );
          return true;
        }
        sendXml(res, 200, soapReply(avType, action || 'Action', ''));
        return true;
      }

      if (pathname === '/dlna/RenderingControl/control') {
        if (action === 'GetVolume') {
          sendXml(
            res,
            200,
            soapReply(rcType, 'GetVolume', `<CurrentVolume>${state.volume}</CurrentVolume>`)
          );
          return true;
        }
        if (action === 'SetVolume') {
          const v = Math.max(0, Math.min(100, Number(extractTag(body, 'DesiredVolume')) || 0));
          state.volume = Math.round(v);
          emit({ type: 'dlna:volume', volume: state.volume });
          sendXml(res, 200, soapReply(rcType, 'SetVolume', ''));
          return true;
        }
        if (action === 'GetMute') {
          sendXml(res, 200, soapReply(rcType, 'GetMute', `<CurrentMute>${state.mute}</CurrentMute>`));
          return true;
        }
        if (action === 'SetMute') {
          const raw = extractTag(body, 'DesiredMute').toLowerCase();
          state.mute = raw === '1' || raw === 'true' ? 1 : 0;
          emit({ type: 'dlna:mute', muted: state.mute === 1 });
          sendXml(res, 200, soapReply(rcType, 'SetMute', ''));
          return true;
        }
        sendXml(res, 200, soapReply(rcType, action || 'Action', ''));
        return true;
      }

      if (pathname === '/dlna/ConnectionManager/control') {
        if (action === 'GetProtocolInfo') {
          sendXml(
            res,
            200,
            soapReply(cmType, 'GetProtocolInfo', `<Source></Source><Sink>${sinkProtocols}</Sink>`)
          );
          return true;
        }
        if (action === 'GetCurrentConnectionIDs') {
          sendXml(
            res,
            200,
            soapReply(cmType, 'GetCurrentConnectionIDs', '<ConnectionIDs>0</ConnectionIDs>')
          );
          return true;
        }
        if (action === 'GetCurrentConnectionInfo') {
          sendXml(
            res,
            200,
            soapReply(cmType, 'GetCurrentConnectionInfo', '<RcsID>0</RcsID><AVTransportID>0</AVTransportID><Status>OK</Status>')
          );
          return true;
        }
        sendXml(res, 200, soapReply(cmType, action || 'Action', ''));
        return true;
      }
    }

    sendXml(res, 404, '');
    return true;
  }

  function getTargets() {
    return [
      ['upnp:rootdevice', `uuid:${udn}::upnp:rootdevice`],
      [`uuid:${udn}`, `uuid:${udn}`],
      [deviceType, `uuid:${udn}::${deviceType}`],
      [avType, `uuid:${udn}::${avType}`],
      [rcType, `uuid:${udn}::${rcType}`],
      [cmType, `uuid:${udn}::${cmType}`],
    ];
  }

  function sendNotify(nts) {
    if (!ssdpSocket) return;
    const ips = getLocalIps();
    const ip = ips[0];
    if (!ip) return;
    const location = `http://${ip}:${getPort()}/dlna/description.xml`;
    for (const [nt, usn] of getTargets()) {
      const msg = [
        'NOTIFY * HTTP/1.1',
        `HOST: ${SSDP_MULTICAST_ADDR}:${SSDP_PORT}`,
        'CACHE-CONTROL: max-age=1800',
        `LOCATION: ${location}`,
        `NT: ${nt}`,
        `NTS: ${nts}`,
        `USN: ${usn}`,
        'SERVER: AirCast/1.1 UPnP/1.0 DLNA/1.5',
        '',
        '',
      ].join('\r\n');
      const buf = Buffer.from(msg, 'utf8');
      try {
        ssdpSocket.send(buf, 0, buf.length, SSDP_PORT, SSDP_MULTICAST_ADDR);
      } catch {}
    }
  }

  function sendSearchReply(st, rinfo) {
    if (!ssdpSocket) return;
    const ips = getLocalIps();
    const ip = ips[0];
    if (!ip) return;
    const location = `http://${ip}:${getPort()}/dlna/description.xml`;
    const date = new Date().toUTCString();
    const matched =
      st === 'ssdp:all'
        ? getTargets()
        : getTargets().filter(([nt]) => nt.toLowerCase() === st.toLowerCase());
    if (!matched.length) return;
    for (const [nt, usn] of matched) {
      const msg = [
        'HTTP/1.1 200 OK',
        'CACHE-CONTROL: max-age=1800',
        `DATE: ${date}`,
        'EXT:',
        `LOCATION: ${location}`,
        'SERVER: AirCast/1.1 UPnP/1.0 DLNA/1.5',
        `ST: ${nt}`,
        `USN: ${usn}`,
        '',
        '',
      ].join('\r\n');
      const buf = Buffer.from(msg, 'utf8');
      try {
        ssdpSocket.send(buf, 0, buf.length, rinfo.port, rinfo.address);
      } catch {}
    }
  }

  function start() {
    try {
      ssdpSocket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      ssdpSocket.on('error', () => {});
      ssdpSocket.on('message', (msg, rinfo) => {
        const text = msg.toString('utf8');
        if (!/^M-SEARCH\s+\*\s+HTTP\/1\.1/i.test(text)) return;
        const m = /^ST:\s*(.+)$/im.exec(text);
        if (!m) return;
        const st = m[1].trim();
        sendSearchReply(st, rinfo);
      });
      ssdpSocket.bind(SSDP_PORT, '0.0.0.0', () => {
        for (const ip of getLocalIps()) {
          try {
            ssdpSocket.addMembership(SSDP_MULTICAST_ADDR, ip);
          } catch {}
        }
        try {
          ssdpSocket.addMembership(SSDP_MULTICAST_ADDR);
        } catch {}
        try {
          ssdpSocket.setMulticastTTL(4);
        } catch {}
        sendNotify('ssdp:alive');
      });
      announceTimer = setInterval(() => sendNotify('ssdp:alive'), ANNOUNCE_INTERVAL_MS);
    } catch {}
  }

  function stop() {
    if (announceTimer) {
      clearInterval(announceTimer);
      announceTimer = null;
    }
    try {
      sendNotify('ssdp:byebye');
    } catch {}
    try {
      ssdpSocket && ssdpSocket.close();
    } catch {}
    ssdpSocket = null;
  }

  return {
    handleRequest,
    start,
    stop,
    announce: () => sendNotify('ssdp:alive'),
    setTransportStopped: () => {
      state.transportState = 'STOPPED';
    },
  };
}

module.exports = { createDlnaRenderer };
