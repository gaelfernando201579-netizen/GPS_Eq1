function detectarMimePorBytes(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

export function crearCargadorArchivo(nombreCampo) {
  return (req, res, cb) => {
    const fin = typeof cb === 'function' ? cb : () => {};
    const ct = String(req.headers['content-type'] || '');
    const match = ct.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
    if (!match) return fin();
    const boundary = `--${(match[1] || match[2]).trim()}`;
    const chunks = [];
    let total = 0;
    const maxBytes = 5 * 1024 * 1024 + 65536;

    req.on('data', (chunk) => {
      total += chunk.length;
      if (total <= maxBytes) chunks.push(chunk);
    });

    req.on('error', (err) => fin(err));

    req.on('end', () => {
      if (total > maxBytes) {
        return fin(new Error('El archivo excede el límite de 5 MB.'));
      }
      const raw = Buffer.concat(chunks);
      const rawLatin1 = raw.toString('latin1');
      const partes = rawLatin1.split(boundary);

      for (const parte of partes) {
        if (!parte || parte === '--\r\n' || parte === '--') continue;
        const sepIdx = parte.indexOf('\r\n\r\n');
        if (sepIdx === -1) continue;
        const cabeceras = parte.slice(0, sepIdx);
        if (!cabeceras.includes(`name="${nombreCampo}"`)) continue;

        const fnMatch = cabeceras.match(/filename="([^"]*)"/i);
        const mimeMatch = cabeceras.match(/Content-Type:\s*([^\r\n]+)/i);
        let cuerpoLatin1 = parte.slice(sepIdx + 4);
        if (cuerpoLatin1.endsWith('\r\n')) {
          cuerpoLatin1 = cuerpoLatin1.slice(0, -2);
        }
        const buffer = Buffer.from(cuerpoLatin1, 'latin1');
        const mimetype = (mimeMatch ? mimeMatch[1].trim() : '').toLowerCase();
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimetype)) {
          return fin();
        }
        req.file = {
          fieldname: nombreCampo,
          originalname: fnMatch ? fnMatch[1] : 'imagen.jpg',
          mimetype,
          buffer,
          size: buffer.length
        };
        break;
      }
      return fin();
    });
  };
}

export const cargarComprobante = crearCargadorArchivo('comprobante');

export async function validarImagen(file) {
  if (!file || !file.buffer) {
    throw Object.assign(new Error('Selecciona una imagen JPG, PNG o WEBP de máximo 5 MB.'), { status: 400 });
  }
  const tipo = detectarMimePorBytes(file.buffer);
  if (!tipo || !['image/jpeg', 'image/png', 'image/webp'].includes(tipo.mime)) {
    throw Object.assign(new Error('Formato real de imagen no permitido.'), { status: 400 });
  }
  return { buffer: file.buffer, mime: tipo.mime, ext: tipo.ext };
}
